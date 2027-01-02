package main

import (
	"bufio"
	"crypto/tls"
	"encoding/base64"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"time"
)

func DialAddrViaHttpProxy(dialer net.Dialer, addr string, proxyUrl *url.URL, allowInsecure bool, userAgent string) (net.Conn, error) {
	isSecure, proxyHost, err := getCleanHost(proxyUrl)
	if err != nil {
		return nil, err
	}

	fmt.Printf("Dialing proxy connect %s to %s\n", proxyHost, addr)
	connectReq := &http.Request{
		Method: "CONNECT",
		URL:    &url.URL{Host: addr},
		Host:   addr,
		Header: make(http.Header),
	}
	if userAgent != "" {
		connectReq.Header.Set("User-Agent", userAgent)
	}

	if proxyUrl.User != nil {
		password, _ := proxyUrl.User.Password()
		encoded := base64.StdEncoding.EncodeToString([]byte(proxyUrl.User.Username() + ":" + password))
		connectReq.Header.Set("Proxy-Authorization", "Basic "+encoded)
	}

	conn, err := dialer.Dial("tcp", proxyHost)
	if err != nil {
		responseMessage := fmt.Sprintf("HTTP_PROXY_ERR dial failed (%s)", err)
		return nil, errors.New(responseMessage)
	}

	owned := true
	defer func() {
		if owned {
			_ = conn.Close()
		}
	}()
	if err := conn.SetDeadline(time.Now().Add(setupTimeout)); err != nil {
		return nil, err
	}
	if isSecure {
		proxyTlsConfig := &tls.Config{}
		if allowInsecure {
			proxyTlsConfig.InsecureSkipVerify = true
		} else {
			sn, _, err := net.SplitHostPort(proxyHost)
			if err != nil {
				responseMessage := fmt.Sprintf("HTTP_PROXY_ERR invalid proxy host format: '%s' (%s)", proxyHost, err)
				return nil, errors.New(responseMessage)
			}
			proxyTlsConfig.ServerName = sn
		}

		// NOTE: this is just the "wrapper" tls connection to the proxy. NOT to the destination
		conn = tls.Client(conn, proxyTlsConfig)
	}

	err = connectReq.Write(conn)
	if err != nil {
		responseMessage := fmt.Sprintf("HTTP_PROXY_ERR writing CONNECT request failed (%s)", err)
		return nil, errors.New(responseMessage)
	}
	// Read response.
	br := bufio.NewReader(conn)

	resp, err := http.ReadResponse(br, connectReq)
	if err != nil {
		conn.Close()
		responseMessage := fmt.Sprintf("HTTP_PROXY_ERR reading CONNECT response failed (%s)", err)
		return nil, errors.New(responseMessage)
	}

	if resp.StatusCode != 200 {
		// The connection is discarded on refusal. Never wait for an unframed
		// body or pass arbitrary response content into the IPC error channel.
		return nil, fmt.Errorf("HTTP_PROXY_ERR connection refused (%d)", resp.StatusCode)
	}
	if err := conn.SetDeadline(time.Time{}); err != nil {
		return nil, err
	}
	owned = false
	if br.Buffered() > 0 {
		return &prefetchedConn{Conn: conn, reader: br}, nil
	}
	return conn, nil
}

type prefetchedConn struct {
	net.Conn
	reader *bufio.Reader
}

func (c *prefetchedConn) Read(p []byte) (int, error) { return c.reader.Read(p) }
func (c *prefetchedConn) CloseWrite() error {
	if half, ok := c.Conn.(interface{ CloseWrite() error }); ok {
		return half.CloseWrite()
	}
	return errors.New("connection does not support half close")
}

func getCleanHost(proxyURL *url.URL) (bool, string, error) {
	host, port := proxyURL.Hostname(), proxyURL.Port()
	if host == "" {
		return false, "", errors.New("HTTP_PROXY_ERR missing host")
	}
	secure := proxyURL.Scheme == "https" || proxyURL.Scheme == "wss"
	if port == "" {
		port = "80"
		if secure {
			port = "443"
		}
	}
	return secure, net.JoinHostPort(host, port), nil
}
