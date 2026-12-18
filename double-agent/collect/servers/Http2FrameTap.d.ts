import { Duplex } from 'stream';
import type { TLSSocket } from 'tls';
export interface IHttp2StreamPriority {
    weight: number;
    dependency: number;
    exclusive: boolean;
}
export interface IHttp2HeadersFrame {
    flags: number;
    priority?: IHttp2StreamPriority;
}
export interface IHttp2PriorityFrame extends IHttp2StreamPriority {
    streamId: number;
}
export default class Http2FrameTap extends Duplex {
    readonly socket: TLSSocket;
    readonly openingFrames: string[];
    readonly priorityFrames: IHttp2PriorityFrame[];
    settings?: [number, number][];
    connectionWindowIncrement?: number;
    private hasOpeningFrames;
    private readonly headersByStreamId;
    private pending;
    private hasPreface;
    private isParsing;
    constructor(socket: TLSSocket);
    getHeadersFrame(streamId: number): IHttp2HeadersFrame | undefined;
    _read(): void;
    _write(chunk: Buffer, encoding: BufferEncoding, callback: (error?: Error) => void): void;
    _final(callback: (error?: Error) => void): void;
    _destroy(error: Error | null, callback: (error?: Error) => void): void;
    private observe;
    private onFrame;
    private stopParsing;
}
