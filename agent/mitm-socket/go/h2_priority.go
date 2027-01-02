package main

import (
	"encoding/binary"
	"strconv"
	"strings"
	"sync"

	"golang.org/x/net/http2/hpack"
)

// H2PriorityWriter puts Chrome's HTTP/2 stream priority back into the HEADERS frames Node writes (#47).
//
// Hero's MITM proxy speaks HTTP/2 to websites with Node's http2 module, over this process's TLS connection. Node
// removed priority signalling in 24.2 and 22.23 (DEP0194), so its HEADERS frames carry no PRIORITY flag. Chrome
// sets it on every request it sends: exclusive, a dependency and a weight. A server that fingerprints HTTP/2 sees
// the difference.
//
// The writer sits between Node (plaintext HTTP/2) and the TLS connection. It parses the frames Node writes and,
// for each HEADERS frame without priority, sets the PRIORITY flag and inserts the five priority bytes. The values
// follow Chrome's own rules (net/spdy in Chromium), measured against Chrome 158:
//
//   - The weight comes from the request's urgency, which Chrome also sends in the `priority` header
//     (RFC 9218, "u=0, i"): urgency 0 gives 256, 1 gives 220, 2 gives 183, 3 (the default, header absent)
//     gives 147, 4 gives 110, 5 gives 74.
//   - The dependency is the newest open stream at the same urgency or, if there is none, at the nearest more
//     urgent level; 0 when no stream is open at or above it. Exclusive is always set.
//
// The header block is decoded with HPACK to read the `priority` header, so the decoder follows Node's encoder
// through the whole connection. Frames whose header block spans CONTINUATION frames are held until the block
// ends. Frames that would grow past 16,384 bytes (the size every peer must accept) are split with a
// CONTINUATION frame.
//
// Chrome sends its first HEADERS frame before it acknowledges the server's SETTINGS (it doesn't wait for them);
// Node acknowledges first. The writer holds a SETTINGS ACK that comes before the first HEADERS frame and sends it
// right after that frame, as Chrome does. Any frame other than SETTINGS and WINDOW_UPDATE releases it earlier.
//
// Streams close when the server ends them (END_STREAM on a DATA or HEADERS frame) or either side resets them;
// ObserveServerFrames is fed the bytes read from the server for that.
type H2PriorityWriter struct {
	mu sync.Mutex

	clientBuffer  []byte
	prefaceLeft   int
	decoder       *hpack.Decoder
	pendingBlock  []byte
	pendingFrames [][]byte

	serverBuffer []byte

	// Chrome writes its first request before it acknowledges the server's SETTINGS; Node acknowledges first
	sentHeaders bool
	heldAck     []byte

	// the newest stream Node opened; stream ids only go up
	lastStreamId uint32

	// open streams by urgency, oldest first
	openByUrgency [8][]uint32
}

const (
	h2FrameHeaderLen = 9
	h2MaxFrameSize   = 16384
	h2FrameData      = 0x0
	h2FrameHeaders   = 0x1
	h2FrameRstStream = 0x3
	h2FrameSettings  = 0x4
	h2FrameWindow    = 0x8
	h2FlagAck        = 0x1
	h2FrameContinue  = 0x9
	h2FlagEndStream  = 0x1
	h2FlagEndHeaders = 0x4
	h2FlagPadded     = 0x8
	h2FlagPriority   = 0x20
	h2DefaultUrgency = 3
	h2ClientPreface  = "PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n"
)

func NewH2PriorityWriter() *H2PriorityWriter {
	decoder := hpack.NewDecoder(4096, nil)
	// the encoder's table size follows the server's SETTINGS; allow any size it may announce
	decoder.SetAllowedMaxDynamicTableSize(1 << 24)
	return &H2PriorityWriter{
		prefaceLeft: len(h2ClientPreface),
		decoder:     decoder,
	}
}

// Http2Weight is Chromium's Spdy3PriorityToHttp2Weight: urgency 0 (highest) to 7.
func Http2Weight(urgency int) int {
	if urgency < 0 {
		urgency = 0
	}
	if urgency > 7 {
		urgency = 7
	}
	steps := float32(255.9) / float32(7)
	return int(steps*float32(7-urgency)) + 1
}

// ParseUrgency reads u= from a `priority` header value; the default is 3.
func ParseUrgency(value string) int {
	for _, part := range strings.Split(value, ",") {
		part = strings.TrimSpace(part)
		if strings.HasPrefix(part, "u=") {
			if urgency, err := strconv.Atoi(strings.TrimPrefix(part, "u=")); err == nil && urgency >= 0 && urgency <= 7 {
				return urgency
			}
		}
	}
	return h2DefaultUrgency
}

// Rewrite takes bytes Node wrote and returns the bytes to send to the server. Incomplete frames are kept until
// the rest arrives.
func (w *H2PriorityWriter) Rewrite(data []byte) []byte {
	w.mu.Lock()
	defer w.mu.Unlock()

	var out []byte
	if w.prefaceLeft > 0 {
		n := len(data)
		if n > w.prefaceLeft {
			n = w.prefaceLeft
		}
		out = append(out, data[:n]...)
		w.prefaceLeft -= n
		data = data[n:]
	}
	w.clientBuffer = append(w.clientBuffer, data...)

	for len(w.clientBuffer) >= h2FrameHeaderLen {
		length := int(w.clientBuffer[0])<<16 | int(w.clientBuffer[1])<<8 | int(w.clientBuffer[2])
		if len(w.clientBuffer) < h2FrameHeaderLen+length {
			break
		}
		frame := make([]byte, h2FrameHeaderLen+length)
		copy(frame, w.clientBuffer)
		w.clientBuffer = w.clientBuffer[h2FrameHeaderLen+length:]
		out = append(out, w.rewriteFrame(frame)...)
	}
	return out
}

func (w *H2PriorityWriter) rewriteFrame(frame []byte) []byte {
	frameType := frame[3]
	flags := frame[4]
	streamId := binary.BigEndian.Uint32(frame[5:9]) & 0x7fffffff

	switch frameType {
	case h2FrameSettings:
		if flags&h2FlagAck != 0 && !w.sentHeaders && w.heldAck == nil {
			w.heldAck = frame
			return nil
		}
		return frame
	case h2FrameWindow:
		return frame
	case h2FrameHeaders:
		// a frame that already has priority (Node before 22.23) is left as it is, but its block is still decoded
		w.trackHeaderBlock(frame, flags&h2FlagPriority != 0)
		return w.flushIfEnded(flags)
	case h2FrameContinue:
		if len(w.pendingFrames) == 0 {
			return frame
		}
		w.pendingFrames = append(w.pendingFrames, frame)
		w.pendingBlock = append(w.pendingBlock, frame[h2FrameHeaderLen:]...)
		return w.flushIfEnded(flags)
	case h2FrameRstStream:
		w.closeStream(streamId)
	}
	// anything else (PING, GOAWAY, DATA, ...) first releases a held SETTINGS ACK
	return append(w.releaseAck(), frame...)
}

func (w *H2PriorityWriter) releaseAck() []byte {
	ack := w.heldAck
	w.heldAck = nil
	return ack
}

func (w *H2PriorityWriter) trackHeaderBlock(frame []byte, hasPriority bool) {
	flags := frame[4]
	payload := frame[h2FrameHeaderLen:]
	start := 0
	end := len(payload)
	if flags&h2FlagPadded != 0 && len(payload) > 0 {
		padLength := int(payload[0])
		start = 1
		end = len(payload) - padLength
	}
	if hasPriority {
		start += 5
	}
	if start > end {
		start = end
	}
	w.pendingFrames = [][]byte{frame}
	w.pendingBlock = append([]byte{}, payload[start:end]...)
}

func (w *H2PriorityWriter) flushIfEnded(flags byte) []byte {
	if flags&h2FlagEndHeaders == 0 {
		return nil
	}
	frames := w.pendingFrames
	block := w.pendingBlock
	w.pendingFrames = nil
	w.pendingBlock = nil

	urgency := h2DefaultUrgency
	fields, err := w.decoder.DecodeFull(block)
	if err == nil {
		for _, field := range fields {
			if field.Name == "priority" {
				urgency = ParseUrgency(field.Value)
			}
		}
	}

	headers := frames[0]
	w.sentHeaders = true
	streamId := binary.BigEndian.Uint32(headers[5:9]) & 0x7fffffff
	// trailers: they end a request that already has its priority
	isTrailers := streamId <= w.lastStreamId
	w.lastStreamId = max(w.lastStreamId, streamId)
	if isTrailers || headers[4]&h2FlagPriority != 0 {
		return append(joinFrames(frames), w.releaseAck()...)
	}

	dependency := w.openStream(streamId, urgency)
	priority := make([]byte, 5)
	binary.BigEndian.PutUint32(priority, dependency|0x80000000)
	priority[4] = byte(Http2Weight(urgency) - 1)

	out := append(insertPriority(headers, priority), joinFrames(frames[1:])...)
	return append(out, w.releaseAck()...)
}

func joinFrames(frames [][]byte) []byte {
	var out []byte
	for _, f := range frames {
		out = append(out, f...)
	}
	return out
}

// insertPriority sets the PRIORITY flag on a HEADERS frame and adds the five bytes after the pad length. If the
// frame then exceeds the maximum frame size, the end of its header block moves into a CONTINUATION frame.
func insertPriority(headers []byte, priority []byte) []byte {
	flags := headers[4] | h2FlagPriority
	payload := headers[h2FrameHeaderLen:]
	prefix := []byte{}
	body := payload
	padding := []byte{}
	if flags&h2FlagPadded != 0 && len(payload) > 0 {
		padLength := int(payload[0])
		prefix = payload[:1]
		body = payload[1 : len(payload)-padLength]
		padding = payload[len(payload)-padLength:]
	}

	newPayload := make([]byte, 0, len(payload)+5)
	newPayload = append(newPayload, prefix...)
	newPayload = append(newPayload, priority...)
	newPayload = append(newPayload, body...)
	newPayload = append(newPayload, padding...)

	if len(newPayload) <= h2MaxFrameSize {
		return frameBytes(h2FrameHeaders, flags, headers[5:9], newPayload)
	}

	// too long: keep what fits in HEADERS, move the rest of the header block to a CONTINUATION frame
	overflow := len(newPayload) - h2MaxFrameSize
	keep := len(body) - overflow
	endHeaders := flags & h2FlagEndHeaders
	flags &^= h2FlagEndHeaders
	headPayload := make([]byte, 0, h2MaxFrameSize)
	headPayload = append(headPayload, prefix...)
	headPayload = append(headPayload, priority...)
	headPayload = append(headPayload, body[:keep]...)
	headPayload = append(headPayload, padding...)
	out := frameBytes(h2FrameHeaders, flags, headers[5:9], headPayload)
	return append(out, frameBytes(h2FrameContinue, endHeaders, headers[5:9], body[keep:])...)
}

func frameBytes(frameType byte, flags byte, streamId []byte, payload []byte) []byte {
	frame := make([]byte, h2FrameHeaderLen+len(payload))
	frame[0] = byte(len(payload) >> 16)
	frame[1] = byte(len(payload) >> 8)
	frame[2] = byte(len(payload))
	frame[3] = frameType
	frame[4] = flags
	copy(frame[5:9], streamId)
	copy(frame[9:], payload)
	return frame
}

// openStream registers a new stream and returns the stream it depends on (Chromium's
// Http2PriorityDependencies::OnStreamCreation).
func (w *H2PriorityWriter) openStream(streamId uint32, urgency int) uint32 {
	var parent uint32
	for level := urgency; level >= 0; level-- {
		if streams := w.openByUrgency[level]; len(streams) > 0 {
			parent = streams[len(streams)-1]
			break
		}
	}
	w.openByUrgency[urgency] = append(w.openByUrgency[urgency], streamId)
	return parent
}

func (w *H2PriorityWriter) closeStream(streamId uint32) {
	for level := range w.openByUrgency {
		streams := w.openByUrgency[level]
		for i, id := range streams {
			if id == streamId {
				w.openByUrgency[level] = append(streams[:i:i], streams[i+1:]...)
				return
			}
		}
	}
}

// ObserveServerFrames reads the frames the server sends, to learn which streams ended.
func (w *H2PriorityWriter) ObserveServerFrames(data []byte) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.serverBuffer = append(w.serverBuffer, data...)
	for len(w.serverBuffer) >= h2FrameHeaderLen {
		length := int(w.serverBuffer[0])<<16 | int(w.serverBuffer[1])<<8 | int(w.serverBuffer[2])
		if len(w.serverBuffer) < h2FrameHeaderLen+length {
			break
		}
		frameType := w.serverBuffer[3]
		flags := w.serverBuffer[4]
		streamId := binary.BigEndian.Uint32(w.serverBuffer[5:9]) & 0x7fffffff
		if frameType == h2FrameRstStream ||
			((frameType == h2FrameData || frameType == h2FrameHeaders) && flags&h2FlagEndStream != 0) {
			w.closeStream(streamId)
		}
		w.serverBuffer = w.serverBuffer[h2FrameHeaderLen+length:]
	}
}
