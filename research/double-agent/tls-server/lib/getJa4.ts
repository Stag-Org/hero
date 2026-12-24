import { createHash } from 'crypto';
import { IClientHelloFields } from '../interfaces/IClientHello';
import { isGreaseValue } from './grease';

const versionCodes: Record<number, string> = {
  0x0304: '13',
  0x0303: '12',
  0x0302: '11',
  0x0301: '10',
  0x0300: 's3',
  0x0200: 's2',
  0x0100: 's1',
};

/**
 * JA4, the ClientHello fingerprint most bot-detection vendors log (FoxIO, https://github.com/FoxIO-LLC/ja4, see
 * technical_details/JA4.md), for a ClientHello sent over TCP. Unlike JA3 it sorts ciphers and extensions, so Chrome's
 * shuffled extension order gives the same value on every connection. GREASE values are left out everywhere.
 */
export default function getJa4(fields: IClientHelloFields): string {
  const ciphers = fields.ciphers.filter(x => !isGreaseValue(x));
  const extensions = fields.extensions.map(x => x.decimal).filter(x => !isGreaseValue(x));
  const versions = fields.supportedVersions.filter(x => !isGreaseValue(x));
  const version = versions.length ? Math.max(...versions) : fields.legacyVersion;

  const a = [
    't',
    versionCodes[version] ?? '00',
    fields.hasServerName || extensions.includes(0) ? 'd' : 'i',
    count(ciphers.length),
    count(extensions.length),
    alpnCode(fields.alpn[0]),
  ].join('');

  const b = ciphers.length ? hash12(ciphers.map(hex4).sort().join(',')) : '000000000000';

  const hashedExtensions = extensions
    .filter(x => x !== 0x0000 && x !== 0x0010)
    .map(hex4)
    .sort()
    .join(',');
  const signatureAlgorithms = fields.signatureAlgorithms
    .filter(x => !isGreaseValue(x))
    .map(hex4)
    .join(',');
  const c = hashedExtensions
    ? hash12(signatureAlgorithms ? `${hashedExtensions}_${signatureAlgorithms}` : hashedExtensions)
    : '000000000000';

  return `${a}_${b}_${c}`;
}

function count(value: number): string {
  return String(Math.min(value, 99)).padStart(2, '0');
}

function hex4(value: number): string {
  return value.toString(16).padStart(4, '0');
}

function hash12(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 12);
}

function alpnCode(protocol?: string): string {
  if (!protocol) return '00';
  const first = protocol.charCodeAt(0);
  const last = protocol.charCodeAt(protocol.length - 1);
  if (isAlphanumeric(first) && isAlphanumeric(last))
    return `${protocol[0]}${protocol[protocol.length - 1]}`;
  const hex = Buffer.from(protocol, 'latin1').toString('hex');
  return `${hex[0]}${hex[hex.length - 1]}`;
}

function isAlphanumeric(code: number): boolean {
  return (
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x41 && code <= 0x5a) ||
    (code >= 0x61 && code <= 0x7a)
  );
}
