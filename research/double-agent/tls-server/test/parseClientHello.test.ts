import * as Fs from 'fs';
import parseClientHello, { cipherName } from '../lib/parseClientHello';
import * as cipherNames from '../spec/ciphers.json';

function fixture(name: string): Buffer {
  return Buffer.from(Fs.readFileSync(`${__dirname}/fixtures/${name}.hex`, 'utf8').trim(), 'hex');
}

// Headless Chrome 158 (Linux), first connection. Headless Chrome sends no ECH extension.
const chrome = parseClientHello(fixture('chrome-158-headless'));
// uTLS's HelloChrome_133 preset, which sends Chrome's GREASE ECH extension
const utls = parseClientHello(fixture('utls-chrome-133'));

test('reads Chrome 158 ClientHello values from the raw bytes', () => {
  const { fields } = chrome;
  expect(fields.legacyVersion).toBe(0x0303);
  expect(fields.ciphers.slice(1)).toEqual([
    0x1301, 0x1302, 0x1303, 0xc02b, 0xc02f, 0xc02c, 0xc030, 0xcca9, 0xcca8, 0xc013, 0xc014, 0x009c,
    0x009d, 0x002f, 0x0035,
  ]);
  expect(fields.supportedGroups.slice(1)).toEqual([4588, 29, 23, 24]);
  expect(fields.supportedVersions.slice(1)).toEqual([0x0304, 0x0303]);
  expect(fields.alpn).toEqual(['h2', 'http/1.1']);
  expect(fields.keyShares.slice(1)).toEqual([
    { group: 4588, length: 1216 },
    { group: 29, length: 32 },
  ]);
  expect(fields.applicationSettings).toEqual([{ decimal: 17613, protocols: ['h2'] }]);
  expect(fields.certificateCompression).toEqual([2]);
  expect(fields.pskKeyExchangeModes).toEqual([1]);
  // GREASE first, then the ML-DSA schemes Chrome added in 155
  expect(fields.signatureAlgorithms.slice(1)).toEqual([
    0x0904, 0x0905, 0x0906, 0x0403, 0x0804, 0x0401, 0x0503, 0x0805, 0x0501, 0x0806, 0x0601,
  ]);
  expect(fields.hasServerName).toBe(true);
});

test('names every value from its own tables', () => {
  const names = chrome.extensions.map(x => x.type);
  expect(names[0]).toBe('GREASE');
  expect(names).toEqual(
    expect.arrayContaining(['trust_anchors', 'application_settings', 'key_share', 'server_name']),
  );
  expect(names).not.toContain('UNKNOWN');
  expect(chrome.ciphers[0]).toMatch(/^\{0x([0-9A-F])A, 0x\1A\} GREASE$/);
  expect(chrome.ciphers[1]).toBe('{0x13, 0x01} TLS_AES_128_GCM_SHA256');
  expect(chrome.extensions.find(x => x.type === 'supported_groups').values.slice(1)).toEqual([
    'X25519MLKEM768 (4588)',
    'x25519 (29)',
    'secp256r1 (23)',
    'secp384r1 (24)',
  ]);
});

test('computes JA4', () => {
  // 8daaf6152771 is Chrome's well-known JA4 cipher hash
  expect(chrome.ja4).toBe('t13d1516h2_8daaf6152771_447d952d5833');
  expect(utls.ja4).toMatch(/^t13d1516h2_8daaf6152771_/);
});

test('reads the outer ECH extension', () => {
  expect(chrome.fields.encryptedClientHello).toBeUndefined();
  const ech = utls.fields.encryptedClientHello;
  expect(ech).toMatchObject({ type: 0, kdf: 1, aead: 1, encLength: 32 });
  expect(ech.payloadLength % 32).toBe(16);
});

test('keeps the raw bytes, without the server name', () => {
  const raw = Buffer.from(chrome.raw, 'hex');
  expect(raw.length).toBe(fixture('chrome-158-headless').length);
  expect(raw.includes('collect')).toBe(false);
  expect(raw.includes('************************')).toBe(true);
});

test('rejects a truncated ClientHello', () => {
  expect(() => parseClientHello(fixture('chrome-158-headless').subarray(0, 100))).toThrow(
    'truncated',
  );
});

test('names every cipher in the table, whichever case its key has', () => {
  for (const [key, name] of Object.entries(cipherNames)) {
    if (!/^0x[0-9a-f]{4}$/i.test(key)) continue;
    expect(cipherName(Number(key))).toBe(name);
  }
  expect(cipherName(0xc05c)).toBe('TLS_ECDHE_ECDSA_WITH_ARIA_128_GCM_SHA256');
});
