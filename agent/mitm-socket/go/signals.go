package main

import (
	"fmt"
	"os"
	"os/signal"
	"sync/atomic"
	"syscall"
)

type Signals struct {
	sigc     chan os.Signal
	isClosed atomic.Bool
}

// IsClosed is safe to call from any goroutine (#199)
func (sigs *Signals) IsClosed() bool {
	return sigs.isClosed.Load()
}

func RegisterSignals() *Signals {
	sigc := make(chan os.Signal, 1)
	signals := &Signals{
		sigc: sigc,
	}

	signal.Notify(sigc, os.Interrupt, os.Kill, syscall.SIGINT, syscall.SIGTERM)

	go func() {
		// Explicit shutdown and EOF from a departing parent both stop the worker.
		_, _ = fmt.Scanf("disconnect")
		sigc <- syscall.SIGINT
	}()

	go func(sigs *Signals) {
		<-sigc
		sigs.isClosed.Store(true)
	}(signals)

	return signals
}
