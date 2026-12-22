import { IncomingHttpHeaders } from 'http';
export default class ServerResponse {
    finished: boolean;
    private readonly child;
    private readonly connectionId;
    private statusCode?;
    private headers?;
    constructor(child: any, { connectionId }: {
        connectionId: string;
    });
    writeHead(status: number, headers?: IncomingHttpHeaders): this;
    end(body?: string, headers?: Record<string, string>): void;
}
