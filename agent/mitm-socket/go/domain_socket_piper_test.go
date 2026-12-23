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
