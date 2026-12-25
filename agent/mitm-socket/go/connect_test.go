package main

import "testing"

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
