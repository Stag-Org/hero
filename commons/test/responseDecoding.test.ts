import * as zlib from 'node:zlib';
import { decompressBuffer } from '../lib/bufferUtils';

const body = Buffer.from('recorded text');
test('accepts whitespace, mixed case, aliases and identity', async () => {
  expect(await decompressBuffer(zlib.gzipSync(body), ' GZip ')).toEqual(body);
  expect(await decompressBuffer(zlib.deflateRawSync(body), 'identity, X-Deflate')).toEqual(body);
});
test('decodes encodings in reverse order', async () => {
  const bytes = zlib.brotliCompressSync(zlib.gzipSync(body));
  expect(await decompressBuffer(bytes, 'gzip, br')).toEqual(body);
});
test.each(['br', 'deflate', 'gzip', 'zstd'])('empty bodies need no %s decoder', async encoding => {
  const empty = Buffer.alloc(0);
  expect(await decompressBuffer(empty, encoding)).toBe(empty);
});
test('zstd decodes on supported runtimes or reports missing runtime support', async () => {
  const compress = (zlib as any).zstdCompressSync;
  if (compress) {
    expect(await decompressBuffer(compress(body), 'zstd')).toEqual(body);
  } else {
    await expect(decompressBuffer(body, 'zstd')).rejects.toThrow(/zstd/i);
  }
});
test('unknown codecs leave the entire payload intact', async () => {
  const bytes = zlib.gzipSync(body);
  expect(await decompressBuffer(bytes, 'other, gzip')).toBe(bytes);
  expect(await decompressBuffer(null, 'gzip')).toBeNull();
});
