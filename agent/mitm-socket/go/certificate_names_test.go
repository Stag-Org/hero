package main

import (
	"crypto/x509"
	"net"
	"reflect"
	"testing"
)

func TestCertificateNames(t *testing.T) {
	leaf := &x509.Certificate{
		DNSNames:    []string{"example.com", "*.example.com"},
		IPAddresses: []net.IP{net.ParseIP("127.0.0.1"), net.ParseIP("::1")},
	}
	other := &x509.Certificate{DNSNames: []string{"intermediate.test"}}

	names := CertificateNames([]*x509.Certificate{leaf, other})
	expected := []string{"example.com", "*.example.com", "127.0.0.1", "::1"}
	if !reflect.DeepEqual(names, expected) {
		t.Fatalf("got %v, want %v", names, expected)
	}
	if got := CertificateNames(nil); len(got) != 0 {
		t.Fatalf("expected no names without certificates, got %v", got)
	}
}
