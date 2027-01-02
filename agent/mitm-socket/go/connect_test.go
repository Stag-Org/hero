package main

import (
	"bytes"
	"encoding/json"
	"testing"

	"golang.org/x/net/http2"
)

func TestParseSessionArgsVerifiesCertificatesUnlessTurnedOff(t *testing.T) {
	cases := map[string]bool{
		`{"ipcSocketPath":"/tmp/ipc"}`: true,
		`{"rejectUnauthorized":null}`:  true,
		`{"rejectUnauthorized":true}`:  true,
		`{"rejectUnauthorized":false}`: false,
	}
	for raw, want := range cases {
		sessionArgs := parseSessionArgs([]byte(raw))
		if sessionArgs.RejectUnauthorized != want {
			t.Errorf("parseSessionArgs(%s).RejectUnauthorized = %v, want %v", raw, sessionArgs.RejectUnauthorized, want)
		}
		if sessionArgs.AllowInsecureProxy {
			t.Errorf("parseSessionArgs(%s).AllowInsecureProxy = true, want false", raw)
		}
	}
}

func TestReadAlpsFramesKeepsAcceptChBeforeSettings(t *testing.T) {
	payload := []byte("\x00\x13https://example.com\x00\x03DPR")
	var buf bytes.Buffer
	framer := http2.NewFramer(&buf, nil)
	framer.WriteRawFrame(http2.FrameType(AcceptChFrameType), 0, 0, payload)
	framer.WriteSettings(http2.Setting{ID: http2.SettingMaxConcurrentStreams, Val: 100})

	frames := readAlpsFrames(buf.Bytes())
	if !bytes.Equal(frames.AcceptChPayload, payload) {
		t.Errorf("ACCEPT_CH payload %q, want %q", frames.AcceptChPayload, payload)
	}
	// agent/mitm-socket/index.ts reads these names
	settings, err := json.Marshal(frames.Settings)
	if err != nil || string(settings) != `[{"ID":3,"Val":100}]` {
		t.Errorf("settings %s (%v)", settings, err)
	}
}
