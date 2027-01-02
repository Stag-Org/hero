package main

import (
	"errors"
	"net"
	"net/url"
	"time"
)

const setupTimeout = 15 * time.Second

func Dial(addr string, connectArgs ConnectArgs, sessionArgs SessionArgs) (net.Conn, error) {
	dialTimeout := setupTimeout
	// Return a typed failure before the agent's default ten-second connect timeout.
	if connectArgs.ProxyUrl != "" {
		dialTimeout = 8 * time.Second
	}

	/// Dial the server
	dialer := net.Dialer{
		Control: ConfigureSocket(sessionArgs.TcpTtl, sessionArgs.TcpWindowSize),
		Timeout: dialTimeout,
	}

	if connectArgs.ProxyUrl != "" {
		proxyUrl, err := url.Parse(connectArgs.ProxyUrl)
		if err != nil || proxyUrl.Hostname() == "" {
			// url.Parse errors can include credentials. Never forward them to IPC.
			return nil, errors.New("HTTP_PROXY_ERR invalid proxy URL")
		}

		if proxyUrl.Scheme == "socks5" || proxyUrl.Scheme == "socks5h" {
			return DialAddrViaSock5Proxy(dialer, addr, proxyUrl)
		}

		return DialAddrViaHttpProxy(dialer, addr, proxyUrl, sessionArgs.AllowInsecureProxy, sessionArgs.UserAgent)
	}

	dialConn, err := dialer.Dial("tcp", addr)
	if err != nil {
		return nil, err
	}

	tcpConn, ok := dialConn.(*net.TCPConn)
	if ok {
		if connectArgs.KeepAlive {
			tcpConn.SetKeepAlive(true)
		}
		tcpConn.SetNoDelay(connectArgs.IsWebsocket)
		tcpConn.SetLinger(0)
	}

	return dialConn, nil
}
