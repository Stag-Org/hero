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

func TestAuthorityLockReleasedByClose(t *testing.T) {
	t.Chdir(t.TempDir())
	open := func() *os.File {
		f, err := os.OpenFile(".authority.lock", os.O_RDWR|os.O_CREATE, 0600)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { f.Close() })
		return f
	}
	a, b := open(), open()
	if busy, err := tryAuthorityLock(a); busy || err != nil {
		t.Fatal(busy, err)
	}
	if busy, err := tryAuthorityLock(b); !busy || err != nil {
		t.Fatal(busy, err)
	}
	if err := a.Close(); err != nil {
		t.Fatal(err)
	}
	if busy, err := tryAuthorityLock(b); busy || err != nil {
		t.Fatal(busy, err)
	}
}
