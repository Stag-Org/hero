package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"os"
	"strings"
	"time"

	"golang.org/x/net/http2"

	utls "github.com/refraction-networking/utls"
)

const CertsMode = "certs"

func main() {
	var sessionArgs = parseSessionArgs([]byte(os.Args[1]))
	var certConfig *CertConfig

	signals := RegisterSignals()

	if sessionArgs.Debug {
		fmt.Printf("SessionArgs %#v\n", sessionArgs)
	}

	conn, err := ConnectIpc(sessionArgs.IpcSocketPath)
	if err != nil {
		log.Fatalf("Listening to Ipc DomainSocket Error: %+v\n", err)
	}
	defer conn.Close()

	if sessionArgs.Mode == CertsMode {
		certConfig, err = NewCertConfig(nil, nil)
		if err != nil {
			log.Fatalf("Initializing Cert Config Error: %+v\n", err)
		}

		SendToIpc(0, "init", map[string]interface{}{
			"privateKey": certConfig.privateKeyPEM,
		})
	}

	var msg []byte
	reader := bufio.NewReader(conn)

	for {
		if signals.IsClosed() {
			return
		}
		conn.SetReadDeadline(time.Now().Add(100 * time.Millisecond)) // Set the deadline

		fragment, readErr := reader.ReadBytes('\n')
		msg = append(msg, fragment...)
		if readErr != nil {
			if timeout, ok := readErr.(net.Error); ok && timeout.Timeout() {
				continue
			}
			return
		}
		var connectArgs = ConnectArgs{}
		err = json.Unmarshal(msg, &connectArgs)
		msg = nil
		if err != nil {
			continue
		}

		if sessionArgs.Mode == CertsMode {
			go generateCert(certConfig, connectArgs.Id, connectArgs.Host)
		} else {
			go handleSocket(connectArgs, sessionArgs, signals)
		}
	}
}

func generateCert(config *CertConfig, id int, hostname string) {
	cert, expireDate, err := config.CreateCert(hostname)

	if err != nil {
		SendErrorToIpc(id, "ipcConnect", err)
		return
	}

	SendToIpc(id, "certs", map[string]interface{}{
		"cert":       string(cert),
		"expireDate": expireDate,
	})
}

func handleSocket(connectArgs ConnectArgs, sessionArgs SessionArgs, signals *Signals) {
	var uTlsConn *utls.UConn
	var protocol string
	var applicationSettings []byte
	var alpsFrames AlpsFrames

	id := connectArgs.Id
	if sessionArgs.Debug {
		fmt.Printf("[id=%d] Serving at socket path %+s.\n", id, connectArgs.SocketPath)
	}

	domainConn, connErr := DialOnDomain(connectArgs.SocketPath)
	if connErr != nil {
		SendErrorToIpc(id, "ipcConnect", connErr)
		return
	}
	defer domainConn.Close()

	domainSocketPiper := &DomainSocketPiper{
		client:  domainConn,
		id:      connectArgs.Id,
		debug:   sessionArgs.DebugData,
		signals: signals,
	}
	defer domainSocketPiper.Close()

	addr := destinationAddress(connectArgs.Host, connectArgs.Port)
	dialConn, connectErr := Dial(addr, connectArgs, sessionArgs)

	if connectErr != nil {
		SendErrorToIpc(id, "dial", connectErr)
		return
	}
	defer dialConn.Close()

	if connectArgs.IsSsl {
		var err error
		if err = dialConn.SetDeadline(time.Now().Add(setupTimeout)); err != nil {
			SendErrorToIpc(id, "dial", err)
			return
		}
		uTlsConn, err = EmulateTls(dialConn, addr, sessionArgs, connectArgs)
		if err != nil {
			SendErrorToIpc(id, "emulateTls", err)
			return
		}
		if err = dialConn.SetDeadline(time.Time{}); err != nil {
			SendErrorToIpc(id, "dial", err)
			return
		}
		protocol = uTlsConn.ConnectionState().NegotiatedProtocol
		applicationSettings = uTlsConn.ConnectionState().PeerApplicationSettings
		if applicationSettings != nil {
			alpsFrames = readAlpsFrames(applicationSettings)
		}
		tcpConn, ok := dialConn.(*net.TCPConn)
		if protocol == "h2" && ok {
			tcpConn.SetNoDelay(true)
		}
	}

	connected := map[string]interface{}{
		"alpn":                   protocol,
		"rawApplicationSettings": applicationSettings,
		"alps":                   alpsFrames,
		"remoteAddress":          dialConn.RemoteAddr().String(),
		"localAddress":           dialConn.LocalAddr().String(),
	}
	if uTlsConn != nil {
		// The hosts the website's certificate is valid for. Hero only reuses this connection for
		// another host if the certificate covers it.
		connected["certificateNames"] = CertificateNames(uTlsConn.ConnectionState().PeerCertificates)
	}
	SendToIpc(id, "connected", connected)

	if protocol == "h2" && !sessionArgs.DisableH2Priority {
		domainSocketPiper.h2Priority = NewH2PriorityWriter()
	}

	if uTlsConn != nil {
		domainSocketPiper.Pipe(uTlsConn)
	} else {
		domainSocketPiper.Pipe(dialConn)
	}
}

// readAlpsFrames reads the HTTP/2 frames a server sent in its ALPS settings.
func readAlpsFrames(applicationSettings []byte) AlpsFrames {
	alpsFrames := AlpsFrames{}
	framer := http2.NewFramer(new(bytes.Buffer), bytes.NewBuffer(applicationSettings))
	framer.AllowIllegalReads = true

	for {
		frame, err := framer.ReadFrame()
		if frame == nil || err != nil {
			return alpsFrames
		}
		if unknown, ok := frame.(*http2.UnknownFrame); ok == true {
			header := frame.Header()
			if uint8(header.Type) == AcceptChFrameType {
				// the framer reuses the payload's memory for the next frame
				alpsFrames.AcceptChPayload = bytes.Clone(unknown.Payload())
			}
		}
		if settings, ok := frame.(*http2.SettingsFrame); ok == true {
			alpsFrames.Settings = []http2.Setting{}
			for i := 0; i < settings.NumSettings(); i++ {
				alpsFrames.Settings = append(alpsFrames.Settings, settings.Setting(i))
			}
		}
	}
}

var AcceptChFrameType uint8 = 0x89

type AlpsFrames struct {
	AcceptChPayload []byte
	Settings        []http2.Setting
}

type ConnectArgs struct {
	Id                  int
	SocketPath          string
	Host                string
	Port                string
	IsSsl               bool
	Servername          string
	ProxyUrl            string
	KeepAlive           bool
	IsWebsocket         bool
	KeylogPath          string
	ApplicationSettings map[string]string
}

type SessionArgs struct {
	IpcSocketPath      string
	RejectUnauthorized bool
	UserAgent          string
	ClientHelloId      string
	TcpTtl             int
	TcpWindowSize      int
	Debug              bool
	DebugData          bool
	Mode               string
	// skips verifying an https upstream proxy's certificate. RejectUnauthorized only applies to websites
	AllowInsecureProxy bool
	// leaves Node's HTTP/2 HEADERS frames without Chrome's stream priority (#47)
	DisableH2Priority bool
}

// parseSessionArgs reads a session's options. Certificates are verified unless RejectUnauthorized is false.
func parseSessionArgs(data []byte) SessionArgs {
	sessionArgs := SessionArgs{RejectUnauthorized: true}
	json.Unmarshal(data, &sessionArgs)
	return sessionArgs
}

func destinationAddress(host, port string) string {
	if strings.HasPrefix(host, "[") && strings.HasSuffix(host, "]") {
		host = host[1 : len(host)-1]
	}
	return net.JoinHostPort(host, port)
}
