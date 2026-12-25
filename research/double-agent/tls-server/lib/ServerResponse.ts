import { ChildProcess } from 'child_process';
import { IncomingHttpHeaders } from 'http';

// The answer to a request from the tls-server child: end() sends it to the child, which writes it to the connection.
export default class ServerResponse {
  public finished = false;

  private readonly child: ChildProcess;
  private readonly connectionId: string;
  private statusCode?: number;
  private headers?: IncomingHttpHeaders;

  constructor(child, { connectionId }: { connectionId: string }) {
    this.child = child;
    this.connectionId = connectionId;
  }

  writeHead(status: number, headers?: IncomingHttpHeaders): this {
    this.statusCode = status;
    if (headers) this.headers = { ...this.headers, ...headers };
    return this;
  }

  end(body?: string, headers?: Record<string, string>): void {
    if (this.finished) return;
    this.finished = true;
    if (headers) this.headers = { ...this.headers, ...headers };
    this.child.send({
      response: {
        connectionId: this.connectionId,
        status: this.statusCode,
        body,
        headers: this.headers,
      },
    });
  }
}
