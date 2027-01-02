package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// An https proxy with a certificate that no root trusts. It answers every CONNECT with 200.
func startUntrustedHttpsProxy(t *testing.T) *httptest.Server {
	proxy := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(proxy.Close)
	return proxy
}

func TestDialVerifiesHttpsProxyWhenWebsiteCertificatesAreNotVerified(t *testing.T) {
	proxy := startUntrustedHttpsProxy(t)
	conn, err := Dial("example.org:443", ConnectArgs{ProxyUrl: proxy.URL}, SessionArgs{RejectUnauthorized: false})
	if err == nil {
		conn.Close()
		t.Fatal("Dial accepted an https proxy whose certificate no root trusts")
	}
	if !strings.Contains(err.Error(), "certificate") {
		t.Fatalf("Dial failed, but not on the proxy's certificate: %v", err)
	}
}

func TestDialSkipsHttpsProxyVerificationWhenAllowed(t *testing.T) {
	proxy := startUntrustedHttpsProxy(t)
	sessionArgs := SessionArgs{RejectUnauthorized: true, AllowInsecureProxy: true}
	conn, err := Dial("example.org:443", ConnectArgs{ProxyUrl: proxy.URL}, sessionArgs)
	if err != nil {
		t.Fatalf("Dial failed: %v", err)
	}
	conn.Close()
}

func TestMalformedProxyDoesNotExposeCredentials(t *testing.T) {
	for _, proxy := range []string{"http://user:secret@invalid:%zz", "http:///missing-host"} {
		_, err := Dial("example.invalid:80", ConnectArgs{ProxyUrl: proxy}, SessionArgs{})
		if err == nil || err.Error() != "HTTP_PROXY_ERR invalid proxy URL" {
			t.Fatal("expected redacted proxy error")
		}
	}
}

func TestRefusalWithoutContentLength(t *testing.T) {
	release := make(chan struct{})
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, rw, err := w.(http.Hijacker).Hijack()
		if err != nil {
			t.Error(err)
			return
		}
		defer conn.Close()
		rw.WriteString("HTTP/1.1 407 Proxy Authentication Required\r\n\r\nprivate text")
		rw.Flush()
		<-release
	}))
	defer proxy.Close()
	defer close(release)
	result := make(chan error, 1)
	go func() {
		_, err := Dial("example.invalid:80", ConnectArgs{ProxyUrl: proxy.URL}, SessionArgs{})
		result <- err
	}()
	select {
	case err := <-result:
		if err == nil || err.Error() != "HTTP_PROXY_ERR connection refused (407)" {
			t.Fatalf("wrong refusal: %v", err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("waiting on an unframed refusal")
	}
}
