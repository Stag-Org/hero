package main

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"os"
	"reflect"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	tls "github.com/refraction-networking/utls"
)

const (
	extServerName    = 0
	extSupportedGrps = 10
	extSigAlgs       = 13
	extALPN          = 16
	extVersions      = 43
	extKeyShare      = 51
	extALPSOld       = 17513
	extALPSNew       = 17613
	extTrustAnchors  = 0xca34
)

// JA4 that uTLS lists for HelloChrome_155, and that its real Chrome 155.0.8059.40 capture produces.
const chrome155JA4 = "t13d1517h2_8daaf6152771_cb7bf5808d99"

func TestClientHelloIdFor(t *testing.T) {
	cases := map[string]tls.ClientHelloID{
		"":           tls.HelloChrome_106_Shuffle,
		"chrome-72":  tls.HelloChrome_72,
		"chrome-120": tls.HelloChrome_120,
		"chrome-130": tls.HelloChrome_120_PQ,
		"chrome-132": tls.HelloChrome_131,
		"chrome-133": tls.HelloChrome_133,
		"chrome-143": tls.HelloChrome_133,
		"chrome-144": tls.HelloChrome_155,
		"chrome-155": tls.HelloChrome_155,
		"chrome-158": tls.HelloChrome_155,
		"chrome-159": tls.HelloChrome_155,
		"chrome-200": tls.HelloChrome_155,
	}
	for id, want := range cases {
		if got := clientHelloIdFor(id); got != want {
			t.Errorf("clientHelloIdFor(%q) = %s, want %s", id, got.Str(), want.Str())
		}
	}
}

// Chrome 143 sessions must keep sending the Chrome 133 hello, which matches real Chrome 143.
func TestChrome143HelloMatchesCapturedChrome143(t *testing.T) {
	want := summaryFromProfileJson(t, "testdata/chrome-143-windows-11-clienthello.json")
	got := summaryFromRaw(t, captureHeroHello(t, "chrome-143", false))
	compareSummaries(t, want, got, true)
	if _, ok := got.extBodies[extTrustAnchors]; ok {
		t.Error("chrome-143 hello must not send trust_anchors")
	}
	if ja4(want) != ja4(got) {
		t.Errorf("JA4 mismatch: profile %s, hero %s", ja4(want), ja4(got))
	}
}

// Compares with uTLS's real Chrome 155 capture (testdata/README.md).
func TestChrome159HelloMatchesRealChrome155Capture(t *testing.T) {
	raw, err := os.ReadFile("testdata/chrome155_clienthello.hex")
	if err != nil {
		t.Fatal(err)
	}
	record, err := hex.DecodeString(strings.TrimSpace(string(raw)))
	if err != nil {
		t.Fatal(err)
	}
	want := summaryFromRaw(t, record)
	got := summaryFromRaw(t, captureHeroHello(t, "chrome-159", false))
	compareSummaries(t, want, got, true)

	if ja4(want) != chrome155JA4 {
		t.Errorf("JA4 of the Chrome 155 capture = %s, want %s", ja4(want), chrome155JA4)
	}
	if ja4(got) != chrome155JA4 {
		t.Errorf("JA4 of Hero's chrome-159 hello = %s, want %s", ja4(got), chrome155JA4)
	}
}

// Compares with real Chrome 158 hellos that DoubleAgent profiled on BrowserStack (as-chrome-158-0/<os>/clienthello.json).
// To check another capture, set HERO_CLIENTHELLO_JSON to its clienthello.json and HERO_CLIENTHELLO_ID to its
// clientHelloId (default chrome-158).
func TestChromeHelloMatchesProfiledHellos(t *testing.T) {
	cases := map[string]string{
		"testdata/chrome-158-mac-os-15-clienthello.json":  "chrome-158",
		"testdata/chrome-158-windows-11-clienthello.json": "chrome-158",
	}
	if path := os.Getenv("HERO_CLIENTHELLO_JSON"); path != "" {
		id := os.Getenv("HERO_CLIENTHELLO_ID")
		if id == "" {
			id = "chrome-158"
		}
		cases = map[string]string{path: id}
	}
	for path, id := range cases {
		t.Run(path, func(t *testing.T) {
			want := summaryFromProfileJson(t, path)
			got := summaryFromRaw(t, captureHeroHello(t, id, false))
			compareSummaries(t, want, got, true)
			if ja4(want) != ja4(got) {
				t.Errorf("JA4 mismatch: profile %s, hero %s", ja4(want), ja4(got))
			}
		})
	}
}

func TestWebsocketHelloDropsOnlyAlpn(t *testing.T) {
	for _, id := range []string{"chrome-143", "chrome-158"} {
		normal := summaryFromRaw(t, captureHeroHello(t, id, false))
		ws := summaryFromRaw(t, captureHeroHello(t, id, true))
		if _, ok := ws.extBodies[extALPN]; ok {
			t.Errorf("%s websocket hello still sends ALPN", id)
		}
		var expected []uint16
		for _, ext := range normal.Extensions {
			if ext != extALPN {
				expected = append(expected, ext)
			}
		}
		if !reflect.DeepEqual(expected, ws.Extensions) {
			t.Errorf("%s websocket extensions = %v, want %v", id, ws.Extensions, expected)
		}
		if !strings.Contains(ja4(ws), "00_") {
			t.Errorf("%s websocket JA4 %s should have no ALPN", id, ja4(ws))
		}
	}
}

// captureHeroHello runs EmulateTls against an in-memory peer and returns the first TLS record it sends.
func captureHeroHello(t *testing.T, clientHelloId string, isWebsocket bool) []byte {
	t.Helper()
	client, server := net.Pipe()
	done := make(chan struct{})
	go func() {
		defer close(done)
		_, _ = EmulateTls(client, "example.com:443", SessionArgs{ClientHelloId: clientHelloId}, ConnectArgs{
			Servername:  "example.com",
			IsWebsocket: isWebsocket,
		})
		client.Close()
	}()
	_ = server.SetReadDeadline(time.Now().Add(10 * time.Second))
	header := make([]byte, 5)
	if _, err := io.ReadFull(server, header); err != nil {
		t.Fatal(err)
	}
	body := make([]byte, binary.BigEndian.Uint16(header[3:5]))
	if _, err := io.ReadFull(server, body); err != nil {
		t.Fatal(err)
	}
	server.Close()
	<-done
	return append(header, body...)
}

// helloSummary holds what the comparison checks. GREASE values are dropped, and extensions are sorted because
// Chrome shuffles them. Everything else keeps Chrome's order.
type helloSummary struct {
	Ciphers    []uint16
	Extensions []uint16
	Groups     []uint16
	KeyShares  []uint16
	SigAlgs    []uint16
	Versions   []uint16
	ALPN       []string
	ALPS       []string
	extBodies  map[uint16][]byte
}

func isGrease(v uint16) bool {
	return v&0x0f0f == 0x0a0a && v>>8 == v&0xff
}

func compareSummaries(t *testing.T, want, got helloSummary, compareTrustAnchors bool) {
	t.Helper()
	check := func(name string, w, g any) {
		if !reflect.DeepEqual(w, g) {
			t.Errorf("%s differ:\n  real Chrome: %v\n  Hero:        %v", name, w, g)
		}
	}
	if prefersChaCha20(want.Ciphers) && !prefersChaCha20(got.Ciphers) {
		// BoringSSL puts ChaCha20 first on CPUs without AES acceleration. Some BrowserStack Windows VMs capture
		// that order (e.g. Chrome 140 and 158 on Windows 11, but not 141-143); real desktops have AES-NI and send
		// AES first, which is what Hero sends. Compare the suites without their order.
		t.Logf("real Chrome put ChaCha20 first (no AES hardware on the capture machine); comparing cipher sets")
		check("cipher suites", sortedCopy(want.Ciphers), sortedCopy(got.Ciphers))
	} else {
		check("cipher suites", want.Ciphers, got.Ciphers)
	}
	check("extensions", want.Extensions, got.Extensions)
	check("supported groups", want.Groups, got.Groups)
	check("key share groups", want.KeyShares, got.KeyShares)
	check("signature algorithms", want.SigAlgs, got.SigAlgs)
	check("supported versions", want.Versions, got.Versions)
	check("ALPN", want.ALPN, got.ALPN)
	check("ALPS protocols", want.ALPS, got.ALPS)
	if compareTrustAnchors {
		w, g := want.extBodies[extTrustAnchors], got.extBodies[extTrustAnchors]
		if hex.EncodeToString(w) != hex.EncodeToString(g) {
			t.Errorf("trust_anchors bodies differ (Chrome's root store changed?):\n  real Chrome: %x\n  Hero:        %x", w, g)
		}
	}
}

func prefersChaCha20(ciphers []uint16) bool {
	return len(ciphers) > 0 && ciphers[0] == tls.TLS_CHACHA20_POLY1305_SHA256
}

func sortedCopy(values []uint16) []uint16 {
	out := append([]uint16(nil), values...)
	sort.Slice(out, func(i, j int) bool { return out[i] < out[j] })
	return out
}

func ja4(s helloSummary) string {
	version := "00"
	for _, v := range s.Versions {
		if v == tls.VersionTLS13 {
			version = "13"
			break
		}
	}
	sni := "i"
	if _, ok := s.extBodies[extServerName]; ok {
		sni = "d"
	}
	alpn := "00"
	if len(s.ALPN) > 0 && len(s.ALPN[0]) > 0 {
		first := s.ALPN[0]
		alpn = first[:1] + first[len(first)-1:]
	}
	hash := func(parts []string) string {
		sum := sha256.Sum256([]byte(strings.Join(parts, ",")))
		return hex.EncodeToString(sum[:])[:12]
	}
	hexList := func(values []uint16, sorted bool, skip ...uint16) []string {
		var out []string
	outer:
		for _, v := range values {
			for _, x := range skip {
				if v == x {
					continue outer
				}
			}
			out = append(out, fmt.Sprintf("%04x", v))
		}
		if sorted {
			sort.Strings(out)
		}
		return out
	}
	extHash := hexList(s.Extensions, true, extServerName, extALPN)
	sigs := hexList(s.SigAlgs, false)
	return fmt.Sprintf("t%s%s%02d%02d%s_%s_%s", version, sni, len(s.Ciphers), len(s.Extensions), alpn,
		hash(hexList(s.Ciphers, true)), hash([]string{strings.Join(extHash, ",") + "_" + strings.Join(sigs, ",")}))
}

/////// RAW CLIENTHELLO ////////////////////////////////////////////////////////////////////////////////

type reader struct {
	t   *testing.T
	buf []byte
}

func (r *reader) bytes(n int) []byte {
	if len(r.buf) < n {
		r.t.Fatalf("truncated ClientHello: need %d bytes, have %d", n, len(r.buf))
	}
	out := r.buf[:n]
	r.buf = r.buf[n:]
	return out
}
func (r *reader) u8() int     { return int(r.bytes(1)[0]) }
func (r *reader) u16() uint16 { return binary.BigEndian.Uint16(r.bytes(2)) }
func (r *reader) vec8() *reader {
	return &reader{r.t, r.bytes(r.u8())}
}
func (r *reader) vec16() *reader {
	return &reader{r.t, r.bytes(int(r.u16()))}
}
func (r *reader) u16s() []uint16 {
	var out []uint16
	for len(r.buf) > 0 {
		if v := r.u16(); !isGrease(v) {
			out = append(out, v)
		}
	}
	return out
}
func (r *reader) strings8() []string {
	var out []string
	for len(r.buf) > 0 {
		out = append(out, string(r.vec8().buf))
	}
	return out
}

func summaryFromRaw(t *testing.T, record []byte) helloSummary {
	t.Helper()
	r := &reader{t, record}
	if r.u8() != 22 {
		t.Fatal("not a TLS handshake record")
	}
	r.bytes(4) // record version + length
	if r.u8() != 1 {
		t.Fatal("not a ClientHello")
	}
	r.bytes(3)  // handshake length
	r.bytes(34) // legacy version + random
	r.vec8()    // session id
	s := helloSummary{extBodies: map[uint16][]byte{}}
	s.Ciphers = r.vec16().u16s()
	r.vec8() // compression
	exts := r.vec16()
	for len(exts.buf) > 0 {
		id := exts.u16()
		body := exts.vec16()
		if isGrease(id) {
			continue
		}
		s.Extensions = append(s.Extensions, id)
		s.extBodies[id] = append([]byte(nil), body.buf...)
		switch id {
		case extSupportedGrps:
			s.Groups = body.vec16().u16s()
		case extSigAlgs:
			s.SigAlgs = body.vec16().u16s()
		case extVersions:
			s.Versions = body.vec8().u16s()
		case extALPN:
			s.ALPN = body.vec16().strings8()
		case extALPSOld, extALPSNew:
			s.ALPS = body.vec16().strings8()
		case extKeyShare:
			shares := body.vec16()
			for len(shares.buf) > 0 {
				group := shares.u16()
				shares.vec16()
				if !isGrease(group) {
					s.KeyShares = append(s.KeyShares, group)
				}
			}
		}
	}
	sort.Slice(s.Extensions, func(i, j int) bool { return s.Extensions[i] < s.Extensions[j] })
	return s
}

/////// PROFILED clienthello.json ///////////////////////////////////////////////////////////////////////

var (
	jsonCipher   = regexp.MustCompile(`^\{0x([0-9A-Fa-f]{2}), 0x([0-9A-Fa-f]{2})\}`)
	trailingCode = regexp.MustCompile(`\((0x[0-9A-Fa-f]+|\d+)\)\s*$`)
)

func trailingValue(t *testing.T, value string) uint16 {
	m := trailingCode.FindStringSubmatch(value)
	if m == nil {
		t.Fatalf("no code in %q", value)
	}
	v, err := strconv.ParseUint(m[1], 0, 16)
	if err != nil {
		t.Fatal(err)
	}
	return uint16(v)
}

// hexDump decodes lines such as "0000 - 00 03 02 68 32      ...h2".
func hexDump(t *testing.T, lines []string) []byte {
	var out []byte
	for _, line := range lines {
		_, rest, ok := strings.Cut(line, " - ")
		if !ok {
			t.Fatalf("not a hex dump line: %q", line)
		}
		hexPart, _, _ := strings.Cut(rest, "  ")
		for _, b := range strings.Fields(strings.ReplaceAll(hexPart, "-", " ")) {
			v, err := strconv.ParseUint(b, 16, 8)
			if err != nil {
				t.Fatalf("bad byte %q in %q", b, line)
			}
			out = append(out, byte(v))
		}
	}
	return out
}

func summaryFromProfileJson(t *testing.T, path string) helloSummary {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var profile struct {
		Ciphers    []string `json:"ciphers"`
		Extensions []struct {
			Decimal uint16   `json:"decimal"`
			Values  []string `json:"values"`
		} `json:"extensions"`
	}
	if err := json.Unmarshal(raw, &profile); err != nil {
		t.Fatal(err)
	}
	s := helloSummary{extBodies: map[uint16][]byte{}}
	for _, c := range profile.Ciphers {
		m := jsonCipher.FindStringSubmatch(c)
		if m == nil {
			t.Fatalf("bad cipher %q", c)
		}
		hi, _ := strconv.ParseUint(m[1], 16, 8)
		lo, _ := strconv.ParseUint(m[2], 16, 8)
		if v := uint16(hi<<8 | lo); !isGrease(v) {
			s.Ciphers = append(s.Ciphers, v)
		}
	}
	codes := func(values []string, prefix string) []uint16 {
		var out []uint16
		for _, v := range values {
			if !strings.HasPrefix(v, prefix) {
				continue
			}
			if code := trailingValue(t, v); !isGrease(code) {
				out = append(out, code)
			}
		}
		return out
	}
	for _, ext := range profile.Extensions {
		if isGrease(ext.Decimal) {
			continue
		}
		s.Extensions = append(s.Extensions, ext.Decimal)
		s.extBodies[ext.Decimal] = nil
		switch ext.Decimal {
		case extSupportedGrps:
			s.Groups = codes(ext.Values, "")
		case extSigAlgs:
			s.SigAlgs = codes(ext.Values, "")
		case extVersions:
			s.Versions = codes(ext.Values, "")
		case extKeyShare:
			s.KeyShares = codes(ext.Values, "NamedGroup:")
		case extALPN:
			s.ALPN = ext.Values
		case extALPSOld, extALPSNew:
			s.ALPS = (&reader{t, hexDump(t, ext.Values)}).vec16().strings8()
		case extTrustAnchors:
			s.extBodies[ext.Decimal] = hexDump(t, ext.Values)
		}
	}
	sort.Slice(s.Extensions, func(i, j int) bool { return s.Extensions[i] < s.Extensions[j] })
	return s
}

func TestConcurrentTlsSetup(t *testing.T) {
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			client, server := net.Pipe()
			server.Close()
			defer client.Close()
			// the handshake fails on the closed pipe, after reading the cipher suites that setup changes
			EmulateTls(client, "example.com:443", SessionArgs{ClientHelloId: "chrome-143"}, ConnectArgs{Servername: "example.com"})
		}()
	}
	wg.Wait()
}
