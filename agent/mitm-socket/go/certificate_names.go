package main

import "crypto/x509"

// CertificateNames returns the DNS names and IP addresses the leaf certificate is valid for.
func CertificateNames(peerCertificates []*x509.Certificate) []string {
	names := []string{}
	if len(peerCertificates) == 0 {
		return names
	}
	leaf := peerCertificates[0]
	names = append(names, leaf.DNSNames...)
	for _, ip := range leaf.IPAddresses {
		names = append(names, ip.String())
	}
	return names
}
