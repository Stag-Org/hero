//go:build windows
// +build windows

package main

import "syscall"

func ConfigureTcpTtl(fd uintptr, network string, ttl int) error {
	// IPv6 has its own option (the hop limit)
	if network == "tcp6" {
		return syscall.SetsockoptInt(syscall.Handle(fd), syscall.IPPROTO_IPV6, syscall.IPV6_UNICAST_HOPS, ttl)
	}
	return syscall.SetsockoptInt(syscall.Handle(fd), syscall.IPPROTO_IP, syscall.IP_TTL, ttl)
}

func ConfigureTcpWindowSize(fd uintptr, windowSize int) error {
	return syscall.SetsockoptInt(syscall.Handle(fd), syscall.SOL_SOCKET, syscall.SO_RCVBUF, windowSize)
}
