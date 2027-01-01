package main

import (
	"os"
	"testing"
)

func TestAuthorityStorage(t *testing.T) {
	t.Chdir(t.TempDir())
	_, _, err := NewAuthority()
	if err != nil {
		t.Fatal(err)
	}
	old, err := os.ReadFile("caKey.der")
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Remove("ca.der"); err != nil {
		t.Fatal(err)
	}
	if _, _, err = NewAuthority(); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile("caKey.der", old, 0600); err != nil {
		t.Fatal(err)
	}
	cert, key, err := NewAuthority()
	if err != nil || !key.PublicKey.Equal(cert.PublicKey) {
		t.Fatal("mismatched authority", err)
	}
}
