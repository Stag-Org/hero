import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';

const decompress = promisify(gunzip);
export default async function readCompressedJson(path: string): Promise<any> {
  try {
    const decoded = await decompress(await readFile(path));
    return JSON.parse(decoded.toString('utf8'));
  } catch (error) {
    throw Object.assign(new Error('Cannot read ' + path + ': ' + error.message), { cause: error });
  }
}
