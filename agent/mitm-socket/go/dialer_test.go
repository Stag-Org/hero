package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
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

func TestIPv6Endpoints(t *testing.T) {
	for _, host := range []string{"::1", "[::1]"} {
		if destinationAddress(host, "80") != "[::1]:80" {
			t.Error(host)
		}
	}
	for raw, expected := range map[string]string{"https://[::1]/": "[::1]:443", "http://[::1]": "[::1]:80", "http://[::1]:8080": "[::1]:8080"} {
		u, err := url.Parse(raw)
		if err != nil {
			t.Fatal(err)
		}
		if _, got, err := getCleanHost(u); err != nil || got != expected {
			t.Fatalf("%s: %s %v", raw, got, err)
		}
	}
}

func TestConnectAuthorityAndPrefetchedBytes(t *testing.T) {
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.RequestURI != "example.invalid:80" || r.Header.Get("Proxy-Authorization") != "Basic dXNlcjo=" {
			t.Error("unexpected CONNECT request")
		}
		conn, rw, err := w.(http.Hijacker).Hijack()
		if err != nil {
			t.Error(err)
			return
		}
		defer conn.Close()
		rw.WriteString("HTTP/1.1 200 OK\r\n\r\nhello")
		rw.Flush()
	}))
	defer proxy.Close()
	u, _ := url.Parse(proxy.URL + "/ignored")
	u.User = url.User("user")
	conn, err := Dial("example.invalid:80", ConnectArgs{ProxyUrl: u.String()}, SessionArgs{})
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	data := make([]byte, 5)
	if _, err = io.ReadFull(conn, data); err != nil || string(data) != "hello" {
		t.Fatalf("missing response: %q %v", data, err)
	}
}
