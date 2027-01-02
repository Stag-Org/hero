package main

import (
	"encoding/json"
	"io"
	"net"
	"sync"
	"testing"
	"time"
)

// Run with -race: both copy goroutines and Close set and read the closed flag at once (#199)
func TestPiperSimultaneousEOF(t *testing.T) {
	encoderMutex.Lock()
	if encoder == nil {
		encoder = json.NewEncoder(io.Discard)
	}
	encoderMutex.Unlock()

	for i := 0; i < 20; i++ {
		client, clientPeer := net.Pipe()
		remote, remotePeer := net.Pipe()
		piper := &DomainSocketPiper{id: i, client: client, signals: &Signals{}}

		done := make(chan struct{})
		go func() {
			piper.Pipe(remote)
			close(done)
		}()

		var start sync.WaitGroup
		start.Add(1)
		var closers sync.WaitGroup
		for _, closeFn := range []func(){
			func() { clientPeer.Close() },
			func() { remotePeer.Close() },
			piper.Close,
		} {
			closers.Add(1)
			go func(fn func()) {
				defer closers.Done()
				start.Wait()
				fn()
			}(closeFn)
		}
		start.Done()
		closers.Wait()

		select {
		case <-done:
		case <-time.After(5 * time.Second):
			t.Fatalf("piper %d did not finish after both sides closed", i)
		}
		client.Close()
		remote.Close()
	}
}

func TestPiperDeliversResponseBeforeEOF(t *testing.T) {
	encoderMutex.Lock()
	if encoder == nil {
		encoder = json.NewEncoder(io.Discard)
	}
	encoderMutex.Unlock()
	client, reader := net.Pipe()
	upstream, writer := net.Pipe()
	defer client.Close()
	defer reader.Close()
	defer upstream.Close()
	defer writer.Close()
	piper := &DomainSocketPiper{client: client, signals: &Signals{}}
	done := make(chan struct{})
	go func() {
		piper.Pipe(upstream)
		close(done)
	}()
	const payload = "HTTP/1.0 200 OK\r\n\r\ncomplete body"
	reader.SetReadDeadline(time.Now().Add(3 * time.Second))
	go func() {
		_, _ = io.WriteString(writer, payload)
		writer.Close()
	}()
	body, err := io.ReadAll(reader)
	if err != nil || string(body) != payload {
		t.Fatalf("response %q, error %v", body, err)
	}
	reader.Close()
	select {
	case <-done:
	case <-time.After(4 * time.Second):
		t.Fatal("piper never stopped")
	}
}

func TestTerminalReadUnblocksReverseWrite(t *testing.T) {
	encoderMutex.Lock()
	if encoder == nil {
		encoder = json.NewEncoder(io.Discard)
	}
	encoderMutex.Unlock()
	client, clientPeer := net.Pipe()
	remote, remotePeer := net.Pipe()
	defer client.Close()
	defer clientPeer.Close()
	defer remote.Close()
	defer remotePeer.Close()
	piper := &DomainSocketPiper{client: client, signals: &Signals{}}
	done := make(chan struct{})
	go func() { piper.Pipe(remote); close(done) }()
	clientPeer.SetWriteDeadline(time.Now().Add(time.Second))
	if _, err := clientPeer.Write([]byte("upload")); err != nil {
		t.Fatal(err)
	}
	remote.SetReadDeadline(time.Now())
	piper.Close()
	select {
	case <-done:
	case <-time.After(3 * time.Second):
		t.Fatal("blocked upload outlived shutdown")
	}
}

func TestPiperSignalsEmptyResponse(t *testing.T) {

	encoderMutex.Lock()
	if encoder == nil {
		encoder = json.NewEncoder(io.Discard)
	}
	encoderMutex.Unlock()
	client, reader := net.Pipe()
	upstream, writer := net.Pipe()
	defer client.Close()
	defer reader.Close()
	defer upstream.Close()
	defer writer.Close()
	piper := &DomainSocketPiper{client: client, signals: &Signals{}}
	done := make(chan struct{})
	go func() {
		piper.Pipe(upstream)
		close(done)
	}()
	const payload = ""
	reader.SetReadDeadline(time.Now().Add(time.Second))
	go func() {
		_, _ = io.WriteString(writer, payload)
		writer.Close()
	}()
	body, err := io.ReadAll(reader)
	if err != nil || string(body) != payload {
		t.Fatalf("response %q, error %v", body, err)
	}
	reader.Close()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("piper never stopped")
	}
}
