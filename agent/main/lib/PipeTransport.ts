/**
 * Copyright 2020 Data Liberation Foundation, Inc. All rights reserved.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import Log from '@stag-org/commons/lib/Logger';
import { ChildProcess } from 'child_process';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import IConnectionTransport from '../interfaces/IConnectionTransport';

const { log } = Log(module);

export class PipeTransport implements IConnectionTransport {
  pipeWrite: NodeJS.WritableStream;
  // raw bytes of the message still being read: decoding a chunk on its own would break a UTF-8
  // character split across two chunks (#198)
  pendingChunks: Buffer[] = [];
  events = new EventSubscriber();
  isClosed = false;
  connectedPromise = new Resolvable<void>();

  public onMessageFn?: (message: string) => void;
  public readonly onCloseFns: (() => void)[] = [];

  constructor(childProcess: ChildProcess) {
    // BrowserProcess spawns Chrome with pipes on fds 3 (Chrome reads) and 4 (Chrome writes)
    const pipeWrite = childProcess.stdio[3] as NodeJS.WritableStream;
    const pipeRead = childProcess.stdio[4] as NodeJS.ReadableStream;
    this.pipeWrite = pipeWrite;
    this.events.on(pipeRead, 'data', this.onData.bind(this));
    this.events.on(pipeRead, 'close', () => this.disconnect());
    this.events.on(pipeRead, 'error', error => {
      if (error.code === 'EPIPE') {
        error.stack = `Could not read connection with Browser Process: ${error.message}`;
      }
      log.error('PipeTransport.ReadError', { error, sessionId: null });
      this.disconnect(error);
    });
    this.events.on(pipeWrite, 'error', error => {
      if (error.code === 'EPIPE') {
        error.stack = `Could not write to connection with Browser Process: ${error.message}`;
      }
      if (this.isClosed) return;
      if (error.code !== 'EPIPE') {
        log.error('PipeTransport.WriteError', { error, sessionId: null });
      }
      this.disconnect(error);
    });
  }

  send(message: string): boolean {
    if (this.isClosed) return false;
    try {
      this.pipeWrite.write(`${message}\0`, error => {
        if (error) this.disconnect(error);
        else this.connectedPromise.resolve();
      });
      return !this.isClosed;
    } catch (error) {
      this.disconnect(error as Error);
      return false;
    }
  }

  close(): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.pendingChunks.length = 0;
    this.connectedPromise.reject(new Error('Browser pipe closed'), true);
    this.events.close('error');
  }

  private emit(message: string): void {
    if (!this.onMessageFn) return;
    setImmediate(() => {
      if (!this.isClosed) this.onMessageFn?.(message);
    });
  }

  private disconnect(error?: Error): void {
    if (this.isClosed) return;
    if (error) this.connectedPromise.reject(error, true);
    this.close();
    log.info('PipeTransport.Closed');
    for (const close of this.onCloseFns) close();
  }

  private onData(buffer: Buffer): void {
    this.connectedPromise.resolve();
    let start = 0;
    let end = buffer.indexOf(0);
    while (end !== -1) {
      const tail = buffer.subarray(start, end);
      const bytes = this.pendingChunks.length ? Buffer.concat([...this.pendingChunks, tail]) : tail;
      this.pendingChunks.length = 0;
      this.emit(bytes.toString('utf8'));
      start = end + 1;
      end = buffer.indexOf(0, start);
    }
    if (start < buffer.length) this.pendingChunks.push(buffer.subarray(start));
  }
}
