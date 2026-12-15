import * as net from 'net';

export default interface IHttpSocketWrapper {
  id: number;
  alpn: string;
  // unset until the connection exists (or after it closes)
  socket?: net.Socket;
  dnsResolvedIp?: string;
  remoteAddress?: string;
  localAddress?: string;
  serverName?: string;

  createTime: Date;
  // each time is set when that step happens
  dnsLookupTime?: Date;
  connectTime?: Date;
  errorTime?: Date;
  closeTime?: Date;

  isConnected: boolean;
  isClosing: boolean;

  isHttp2(): boolean;
  close(): void;
}
