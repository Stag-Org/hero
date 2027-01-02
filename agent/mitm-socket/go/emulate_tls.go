package main

import (
	"encoding/base64"
	"io"
	"net"
	"os"
	"strconv"
	"strings"
	"sync"

	tls "github.com/refraction-networking/utls"
)

// connections are set up concurrently, and EnableWeakCiphers changes a list their handshakes read
var enableWeakCiphers = sync.OnceFunc(tls.EnableWeakCiphers)

func EmulateTls(dialConn net.Conn, addr string, sessionArgs SessionArgs, connectArgs ConnectArgs) (*tls.UConn, error) {
	enableWeakCiphers()
	// Upgrade connection with correct TLS signature
	spec, err := ClientHelloSpecFor(sessionArgs.ClientHelloId, connectArgs.IsWebsocket)
	if err != nil {
		return nil, err
	}

	tlsConfig := tls.Config{
		ServerName:         connectArgs.Servername,
		InsecureSkipVerify: !sessionArgs.RejectUnauthorized,
	}

	if connectArgs.KeylogPath != "" {
		var keylog io.Writer
		keylog, err = os.OpenFile(connectArgs.KeylogPath, os.O_WRONLY|os.O_CREATE|os.O_APPEND, 0640)
		if err != nil {
			return nil, err
		}
		tlsConfig.KeyLogWriter = keylog
	}

	if connectArgs.ApplicationSettings != nil {
		tlsConfig.ApplicationSettings = make(map[string][]byte)
		for k, v := range connectArgs.ApplicationSettings {
			value, err := base64.StdEncoding.DecodeString(v)
			if err == nil {
				tlsConfig.ApplicationSettings[k] = value
			}
		}
	}

	tlsConn := tls.UClient(dialConn, &tlsConfig, tls.HelloCustom)

	err = tlsConn.ApplyPreset(&spec)
	if err != nil {
		return nil, err
	}

	err = tlsConn.Handshake()
	if err != nil {
		return nil, err
	}

	return tlsConn, nil
}

// ClientHelloSpecFor returns the uTLS ClientHello spec Hero sends for a clientHelloId such as "chrome-158".
// For websockets the ALPN extension is removed, as Chrome does for a websocket over HTTP/1.1.
func ClientHelloSpecFor(clientHelloId string, isWebsocket bool) (tls.ClientHelloSpec, error) {
	var spec tls.ClientHelloSpec
	var err error
	if clientHelloId == "Safari13" {
		spec = GetSafari13Spec()
	} else {
		spec, err = tls.UTLSIdToSpec(clientHelloIdFor(clientHelloId))
		if err != nil {
			return spec, err
		}
	}

	if isWebsocket {
		tmp := spec.Extensions[:0]
		for _, ext := range spec.Extensions {
			if _, ok := ext.(*tls.ALPNExtension); !ok {
				tmp = append(tmp, ext)
			}
		}
		spec.Extensions = tmp
	}
	return spec, nil
}

func clientHelloIdFor(clientHelloId string) tls.ClientHelloID {
	if !strings.HasPrefix(clientHelloId, "chrome-") {
		// default to latest shuffle
		return tls.HelloChrome_106_Shuffle
	}
	chromeVersionBit := strings.Split(clientHelloId, "chrome-")[1]
	chromeVersion, _ := strconv.ParseInt(chromeVersionBit, 10, 0)
	switch {
	// lowest supported is chrome 72, otherwise channel id extensions crop up
	case chromeVersion < 83:
		return tls.HelloChrome_72
	// application settings added in chrome 91
	case chromeVersion < 91:
		return tls.HelloChrome_83
	// chrome 98 removed tls 1.1, 1.0
	case chromeVersion < 98:
		return tls.HelloChrome_96
	// chrome 110 implemented shuffling
	case chromeVersion < 110:
		return tls.HelloChrome_100
	case chromeVersion < 119:
		return tls.HelloChrome_106_Shuffle
	case chromeVersion < 124:
		return tls.HelloChrome_120
	case chromeVersion < 131:
		return tls.HelloChrome_120_PQ
	case chromeVersion < 133:
		return tls.HelloChrome_131
	// chrome 133 uses the new alps extension. Captured Chrome 143 hellos match this preset exactly.
	case chromeVersion < 144:
		return tls.HelloChrome_133
	// HelloChrome_155 adds the trust_anchors extension (0xca34), GREASE + ML-DSA signature schemes and the new
	// ALPS codepoint, checked by uTLS against a real Chrome 155.0.8059.40 capture. Sources disagree on which
	// release first shipped trust_anchors (146, 150 or 152). Hero has emulation data for Chrome 143 and 158, and
	// real Chrome 158 hellos match this preset on all 7 profiled OSes, so any boundary from 144 to 158 behaves
	// the same. Check new Chrome majors against their captured clienthello.json (see emulate_tls_test.go): the
	// trust anchor list follows Chrome's root store.
	default:
		return tls.HelloChrome_155
	}
}

func removeIndex(s []string, index int) []string {
	return append(s[:index], s[index+1:]...)
}
