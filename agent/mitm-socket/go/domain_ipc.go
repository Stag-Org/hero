package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net"
	"sync"
)

var conn net.Conn
var encoder *json.Encoder

// both copy goroutines of a piper send messages; json.Encoder is not safe for concurrent use (#199)
var encoderMutex sync.Mutex

func ConnectIpc(path string) (net.Conn, error) {
	var err error
	conn, err = DialOnDomain(path)
	if err != nil {
		return nil, err
	}
	encoder = json.NewEncoder(conn)

	return conn, nil
}

func SendToIpc(id int, status string, extras map[string]interface{}) {
	msg := map[string]interface{}{
		"id":     id,
		"status": status,
	}

	if extras != nil {
		for k := range extras {
			msg[k] = extras[k]
		}
	}

	encoderMutex.Lock()
	err := encoder.Encode(&msg)
	encoderMutex.Unlock()
	if err != nil {
		log.Fatalf("[id=%d] WriteMessage Error: %+v\n", id, err)
	}
}

func SendErrorToIpc(id int, step string, err error) {
	msg := map[string]interface{}{
		"id":         id,
		"status":     "error",
		"error-step": step,
		"error":      fmt.Sprintf("%+v", err),
	}
	encoderMutex.Lock()
	writeError := encoder.Encode(&msg)
	encoderMutex.Unlock()

	if writeError != nil {
		log.Fatalf("[id=%d] WriteMessage Error: %+v\n", id, writeError)
	}
}
