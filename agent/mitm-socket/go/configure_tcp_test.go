//go:build !windows

package main

import (
	"net"
	"syscall"
	"testing"
)

func TestTcpTtlAppliesToIpv6(t *testing.T) {
	for _, test := range []struct {
		network, address string
		level, option    int
	}{
		{"tcp4", "127.0.0.1:0", syscall.IPPROTO_IP, syscall.IP_TTL},
		{"tcp6", "[::1]:0", syscall.IPPROTO_IPV6, syscall.IPV6_UNICAST_HOPS},
	} {
		t.Run(test.network, func(t *testing.T) {
			server, err := net.Listen(test.network, test.address)
			if err != nil {
				t.Skipf("%s is not available: %v", test.network, err)
			}
			defer server.Close()
			conn, err := Dial(server.Addr().String(), ConnectArgs{}, SessionArgs{TcpTtl: 77})
			if err != nil {
				t.Fatal(err)
			}
			defer conn.Close()
			if ttl := readSocketOption(t, conn.(*net.TCPConn), test.level, test.option); ttl != 77 {
				t.Fatalf("expected a TTL of 77, got %d", ttl)
			}
		})
	}
}

func readSocketOption(t *testing.T, conn *net.TCPConn, level int, option int) int {
	raw, err := conn.SyscallConn()
	if err != nil {
		t.Fatal(err)
	}
	value := 0
	var optionErr error
	if err := raw.Control(func(fd uintptr) {
		value, optionErr = syscall.GetsockoptInt(int(fd), level, option)
	}); err != nil {
		t.Fatal(err)
	}
	if optionErr != nil {
		t.Fatal(optionErr)
	}
	return value
}
