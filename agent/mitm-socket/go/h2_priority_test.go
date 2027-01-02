package main

import (
	"bytes"
	"strings"
	"testing"

	"golang.org/x/net/http2"
	"golang.org/x/net/http2/hpack"
)

// nodeWriter writes frames the way Node's http2 client does after DEP0194: HEADERS without priority.
type nodeWriter struct {
	buf     bytes.Buffer
	framer  *http2.Framer
	encoder *hpack.Encoder
	block   bytes.Buffer
}

func newNodeWriter() *nodeWriter {
	n := &nodeWriter{}
	n.buf.WriteString(h2ClientPreface)
	n.framer = http2.NewFramer(&n.buf, nil)
	n.encoder = hpack.NewEncoder(&n.block)
	n.framer.WriteSettings(http2.Setting{ID: http2.SettingInitialWindowSize, Val: 6291456})
	return n
}

func (n *nodeWriter) encode(path string, priority string, extra int) []byte {
	n.block.Reset()
	n.encoder.WriteField(hpack.HeaderField{Name: ":method", Value: "GET"})
	n.encoder.WriteField(hpack.HeaderField{Name: ":authority", Value: "example.org"})
	n.encoder.WriteField(hpack.HeaderField{Name: ":scheme", Value: "https"})
	n.encoder.WriteField(hpack.HeaderField{Name: ":path", Value: path})
	if extra > 0 {
		n.encoder.WriteField(hpack.HeaderField{Name: "cookie", Value: strings.Repeat("~", extra), Sensitive: true})
	}
	if priority != "" {
		n.encoder.WriteField(hpack.HeaderField{Name: "priority", Value: priority})
	}
	return append([]byte{}, n.block.Bytes()...)
}

func (n *nodeWriter) headers(stream uint32, path string, priority string) {
	n.framer.WriteHeaders(http2.HeadersFrameParam{
		StreamID: stream, BlockFragment: n.encode(path, priority, 0), EndStream: true, EndHeaders: true,
	})
}

type seenHeaders struct {
	stream   uint32
	priority http2.PriorityParam
	has      bool
	fields   map[string]string
}

// readAll parses what the writer produced, checking the frames are valid HTTP/2 a server would accept.
func readAll(t *testing.T, data []byte) []seenHeaders {
	t.Helper()
	if !bytes.HasPrefix(data, []byte(h2ClientPreface)) {
		t.Fatalf("preface missing")
	}
	framer := http2.NewFramer(nil, bytes.NewReader(data[len(h2ClientPreface):]))
	framer.SetMaxReadFrameSize(h2MaxFrameSize)
	decoder := hpack.NewDecoder(4096, nil)
	framer.ReadMetaHeaders = decoder
	var out []seenHeaders
	for {
		frame, err := framer.ReadFrame()
		if err != nil {
			if err.Error() != "EOF" {
				t.Fatalf("invalid frame: %v", err)
			}
			return out
		}
		if meta, ok := frame.(*http2.MetaHeadersFrame); ok {
			fields := map[string]string{}
			for _, f := range meta.Fields {
				fields[f.Name] = f.Value
			}
			out = append(out, seenHeaders{
				stream: meta.StreamID, priority: meta.Priority, has: meta.HasPriority(), fields: fields,
			})
		}
	}
}

func rewriteInChunks(w *H2PriorityWriter, data []byte, chunk int) []byte {
	var out []byte
	for len(data) > 0 {
		n := chunk
		if n > len(data) {
			n = len(data)
		}
		out = append(out, w.Rewrite(data[:n])...)
		data = data[n:]
	}
	return out
}

func endStream(stream uint32) []byte {
	var buf bytes.Buffer
	http2.NewFramer(&buf, nil).WriteData(stream, true, []byte("ok"))
	return buf.Bytes()
}

func TestWeightsMatchChrome(t *testing.T) {
	// Chrome 158 sends these weights for urgency 0, 1 and 2 (captured with a frame-logging server)
	for urgency, weight := range map[int]int{0: 256, 1: 220, 2: 183, 3: 147, 4: 110, 5: 74, 6: 37, 7: 1} {
		if got := Http2Weight(urgency); got != weight {
			t.Errorf("urgency %d: weight %d, want %d", urgency, got, weight)
		}
	}
	for value, urgency := range map[string]int{"u=0, i": 0, "u=1": 1, "i, u=2": 2, "": 3, "i": 3, "u=9": 3} {
		if got := ParseUrgency(value); got != urgency {
			t.Errorf("%q: urgency %d, want %d", value, got, urgency)
		}
	}
}

// The page load captured from Chrome 158: document, stylesheet, script, image, then a fetch after the
// first four finished.
func TestChromePageLoadOrder(t *testing.T) {
	node := newNodeWriter()
	node.headers(1, "/", "u=0, i")
	node.headers(3, "/style.css", "u=0")
	node.headers(5, "/script.js", "u=1")
	node.headers(7, "/image.png", "u=2, i")
	w := NewH2PriorityWriter()
	out := w.Rewrite(node.buf.Bytes())
	node.buf.Reset()

	// the server finishes the document, stylesheet, script and image
	for _, stream := range []uint32{1, 3, 5, 7} {
		w.ObserveServerFrames(endStream(stream))
	}
	node.headers(9, "/data.json", "u=1, i")
	// no priority header: urgency 3, under the still-open stream 9
	node.headers(11, "/favicon.ico", "")
	out = append(out, w.Rewrite(node.buf.Bytes())...)

	seen := readAll(t, out)
	want := []struct {
		stream uint32
		dep    uint32
		weight int
	}{
		{1, 0, 256}, {3, 1, 256}, {5, 3, 220}, {7, 5, 183}, {9, 0, 220}, {11, 9, 147},
	}
	if len(seen) != len(want) {
		t.Fatalf("got %d HEADERS, want %d", len(seen), len(want))
	}
	for i, x := range want {
		s := seen[i]
		if !s.has || s.stream != x.stream || s.priority.StreamDep != x.dep || !s.priority.Exclusive ||
			int(s.priority.Weight)+1 != x.weight {
			t.Errorf("stream %d: got %+v (has=%v), want dep %d weight %d exclusive", x.stream, s.priority, s.has, x.dep, x.weight)
		}
	}
	if seen[4].fields[":path"] != "/data.json" {
		t.Errorf("header block changed: %v", seen[4].fields)
	}
}

func TestSplitWritesAndByteByByte(t *testing.T) {
	node := newNodeWriter()
	node.headers(1, "/", "u=0, i")
	node.headers(3, "/a.js", "u=1")
	for _, chunk := range []int{1, 7, 100} {
		w := NewH2PriorityWriter()
		seen := readAll(t, rewriteInChunks(w, node.buf.Bytes(), chunk))
		if len(seen) != 2 || seen[1].priority.StreamDep != 1 || seen[1].priority.Weight != 219 {
			t.Errorf("chunk %d: %+v", chunk, seen)
		}
	}
}

func TestContinuationFrames(t *testing.T) {
	node := newNodeWriter()
	block := node.encode("/big", "u=2", 40000)
	// HEADERS without END_HEADERS, then CONTINUATION frames
	node.framer.WriteHeaders(http2.HeadersFrameParam{StreamID: 1, BlockFragment: block[:16000], EndStream: true})
	node.framer.WriteContinuation(1, false, block[16000:32000])
	node.framer.WriteContinuation(1, true, block[32000:])
	w := NewH2PriorityWriter()
	seen := readAll(t, rewriteInChunks(w, node.buf.Bytes(), 4096))
	if len(seen) != 1 || !seen[0].has || seen[0].priority.Weight != 182 || len(seen[0].fields["cookie"]) != 40000 {
		t.Fatalf("got %+v", seen)
	}
}

func TestMaxFrameSizeBoundary(t *testing.T) {
	for _, size := range []int{h2MaxFrameSize - 5, h2MaxFrameSize - 4, h2MaxFrameSize} {
		node := newNodeWriter()
		var block []byte
		// find a cookie length whose encoded block is exactly `size` bytes
		for extra := size - 60; extra < size; extra++ {
			b := node.encode("/", "u=0", extra)
			if len(b) == size {
				block = b
				break
			}
			node = newNodeWriter()
		}
		if block == nil {
			t.Fatalf("no block of %d bytes", size)
		}
		node.framer.WriteHeaders(http2.HeadersFrameParam{StreamID: 1, BlockFragment: block, EndStream: true, EndHeaders: true})
		w := NewH2PriorityWriter()
		seen := readAll(t, w.Rewrite(node.buf.Bytes()))
		if len(seen) != 1 || !seen[0].has || seen[0].priority.Weight != 255 {
			t.Errorf("block %d: %+v", size, seen)
		}
	}
}

func TestPaddedHeaders(t *testing.T) {
	node := newNodeWriter()
	block := node.encode("/padded", "u=1", 0)
	node.framer.WriteHeaders(http2.HeadersFrameParam{
		StreamID: 1, BlockFragment: block, EndStream: true, EndHeaders: true, PadLength: 17,
	})
	w := NewH2PriorityWriter()
	seen := readAll(t, w.Rewrite(node.buf.Bytes()))
	if len(seen) != 1 || seen[0].priority.Weight != 219 || seen[0].fields[":path"] != "/padded" {
		t.Fatalf("got %+v", seen)
	}
}

func TestInterleavedStreamsAndResets(t *testing.T) {
	node := newNodeWriter()
	node.headers(1, "/", "u=0, i")
	node.headers(3, "/a.js", "u=1")
	w := NewH2PriorityWriter()
	out := w.Rewrite(node.buf.Bytes())
	node.buf.Reset()

	// the client resets stream 3, the server ends stream 1 with a HEADERS frame (trailers-only response)
	node.framer.WriteRSTStream(3, http2.ErrCodeCancel)
	var server bytes.Buffer
	sf := http2.NewFramer(&server, nil)
	sf.WriteHeaders(http2.HeadersFrameParam{StreamID: 1, BlockFragment: []byte{0x88}, EndStream: true, EndHeaders: true})
	w.ObserveServerFrames(server.Bytes()[:5])
	w.ObserveServerFrames(server.Bytes()[5:])
	node.headers(5, "/b.js", "u=1")
	out = append(out, w.Rewrite(node.buf.Bytes())...)
	seen := readAll(t, out)
	if len(seen) != 3 || seen[2].priority.StreamDep != 0 {
		t.Fatalf("got %+v", seen)
	}
}

func TestLeavesExistingPriority(t *testing.T) {
	node := newNodeWriter()
	node.framer.WriteHeaders(http2.HeadersFrameParam{
		StreamID: 1, BlockFragment: node.encode("/", "u=3", 0), EndStream: true, EndHeaders: true,
		Priority: http2.PriorityParam{StreamDep: 0, Exclusive: false, Weight: 15},
	})
	node.headers(3, "/next", "u=0")
	w := NewH2PriorityWriter()
	seen := readAll(t, w.Rewrite(node.buf.Bytes()))
	if len(seen) != 2 || seen[0].priority.Weight != 15 || seen[0].priority.Exclusive {
		t.Fatalf("first frame changed: %+v", seen)
	}
	// the HPACK state followed the first block, so the second still decodes
	if seen[1].fields[":path"] != "/next" || seen[1].priority.Weight != 255 {
		t.Fatalf("second frame: %+v", seen[1])
	}
}

func frameSequence(t *testing.T, data []byte) []string {
	t.Helper()
	framer := http2.NewFramer(nil, bytes.NewReader(data[len(h2ClientPreface):]))
	var out []string
	for {
		frame, err := framer.ReadFrame()
		if err != nil {
			return out
		}
		name := frame.Header().Type.String()
		if frame.Header().Flags.Has(http2.FlagSettingsAck) && frame.Header().Type == http2.FrameSettings {
			name += "_ACK"
		}
		out = append(out, name)
	}
}

// Chrome 158: SETTINGS, WINDOW_UPDATE, HEADERS(1), SETTINGS ACK. Node acknowledges the server's SETTINGS before
// its WINDOW_UPDATE.
func TestSettingsAckAfterFirstHeaders(t *testing.T) {
	node := newNodeWriter()
	node.framer.WriteSettingsAck()
	node.framer.WriteWindowUpdate(0, 15663105)
	node.headers(1, "/", "u=0, i")
	node.headers(3, "/a.css", "u=0")
	w := NewH2PriorityWriter()
	got := strings.Join(frameSequence(t, rewriteInChunks(w, node.buf.Bytes(), 3)), ",")
	want := "SETTINGS,WINDOW_UPDATE,HEADERS,SETTINGS_ACK,HEADERS"
	if got != want {
		t.Fatalf("got %s, want %s", got, want)
	}

	// a PING before any request releases the ACK at once
	node = newNodeWriter()
	node.framer.WriteSettingsAck()
	node.framer.WritePing(false, [8]byte{})
	w = NewH2PriorityWriter()
	got = strings.Join(frameSequence(t, w.Rewrite(node.buf.Bytes())), ",")
	if got != "SETTINGS,SETTINGS_ACK,PING" {
		t.Fatalf("got %s", got)
	}
}

// A request's trailers are a second HEADERS frame on its stream. They don't open a stream, so they get no priority.
func TestTrailersKeepTheirStream(t *testing.T) {
	for _, serverEndedFirst := range []bool{false, true} {
		n := newNodeWriter()
		w := NewH2PriorityWriter()
		n.framer.WriteHeaders(http2.HeadersFrameParam{
			StreamID: 1, BlockFragment: n.encode("/upload", "", 0), EndHeaders: true,
		})
		n.framer.WriteData(1, false, []byte("body"))
		out := w.Rewrite(n.buf.Bytes())
		if serverEndedFirst {
			w.ObserveServerFrames(endStream(1))
		}

		n.buf.Reset()
		n.block.Reset()
		n.encoder.WriteField(hpack.HeaderField{Name: "x-checksum", Value: "abc"})
		trailers := append([]byte{}, n.block.Bytes()...)
		n.framer.WriteHeaders(http2.HeadersFrameParam{
			StreamID: 1, BlockFragment: trailers, EndStream: true, EndHeaders: true,
		})
		want := append([]byte{}, n.buf.Bytes()...)
		got := w.Rewrite(want)
		if !bytes.Equal(got, want) {
			t.Errorf("serverEndedFirst=%v: trailers were rewritten: %x, want %x", serverEndedFirst, got, want)
		}
		out = append(out, got...)
		w.ObserveServerFrames(endStream(1))

		n.buf.Reset()
		n.headers(3, "/next", "")
		out = append(out, w.Rewrite(n.buf.Bytes())...)
		headers := readAll(t, out)
		next := headers[len(headers)-1]
		if next.stream != 3 || next.priority.StreamDep != 0 {
			t.Errorf("serverEndedFirst=%v: stream %d depends on ended stream %d", serverEndedFirst, next.stream, next.priority.StreamDep)
		}
	}
}
