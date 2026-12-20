import * as v8 from 'v8';
import * as vm from 'vm';
import HeadersHandler from '../handlers/HeadersHandler';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
import { parseRawHeaders, toLowerCase } from '../lib/Utils';

function collectGarbage(): void {
  if (!global.gc) v8.setFlagsFromString('--expose-gc');
  const gc = (global.gc ?? vm.runInNewContext('gc')) as () => void;
  gc();
  gc();
}

test('lower-cases header names, including names like Object.prototype keys', () => {
  expect(toLowerCase('Content-Type')).toBe('content-type');
  expect(toLowerCase('x-already-lower')).toBe('x-already-lower');
  expect(toLowerCase('Constructor')).toBe('constructor');
  expect(toLowerCase('__proto__')).toBe('__proto__');

  const headers = parseRawHeaders(['__proto__', 'a', 'Constructor', 'b', 'Set-Cookie', 'c']);
  expect(headers.__proto__).toBe('a');
  expect(headers.Constructor).toBe('b');
  expect(headers['Set-Cookie']).toEqual(['c']);
});

test('keeps no memory for the response header names it has read', () => {
  const ctx = {} as IMitmRequestContext;
  const readResponseHeaders = (count: number, offset: number): void => {
    const name = Buffer.alloc(8 * 1024, 'X');
    for (let i = 0; i < count; i += 1) {
      // a new, long name each time, as a website can send
      name.write(`Y${offset + i}-`, 0, 'latin1');
      HeadersHandler.cleanResponseHeaders(ctx, parseRawHeaders([name.toString('latin1'), '1']));
    }
  };
  readResponseHeaders(10, 0);
  collectGarbage();
  const before = process.memoryUsage().heapUsed;

  readResponseHeaders(9e3, 10);
  collectGarbage();
  const retainedMb = (process.memoryUsage().heapUsed - before) / 1024 / 1024;
  // the names alone are over 70 MB
  expect(retainedMb).toBeLessThan(16);
});
