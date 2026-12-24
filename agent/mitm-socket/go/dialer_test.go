package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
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
