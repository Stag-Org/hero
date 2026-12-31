import { createPrivateKey, X509Certificate } from 'crypto';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import { ensureCertificate } from '../lib/doubleAgentCertificate';

const hostNames = ['double-agent.collect', 'sub.double-agent.collect'];
const day = 24 * 60 * 60e3;

let dir: string;
beforeEach(() => {
  dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'double-agent-certificate-'));
});
afterEach(() => Fs.rmSync(dir, { recursive: true, force: true }));

const read = (file: string): string => Fs.readFileSync(Path.join(dir, file), 'utf8');

test('creates a missing certificate for every host name, and leaves nothing else behind', () => {
  expect(ensureCertificate(dir, hostNames)).toBe(true);
  expect(Fs.readdirSync(dir).sort()).toEqual(['fullchain.pem', 'privkey.pem']);
  const cert = new X509Certificate(read('fullchain.pem'));
  for (const name of hostNames) expect(cert.checkHost(name)).toBe(name);
  expect(cert.checkPrivateKey(createPrivateKey(read('privkey.pem')))).toBe(true);
  expect(Date.parse(cert.validTo) - Date.now()).toBeGreaterThan(29 * day);
});

test('keeps a valid certificate', () => {
  ensureCertificate(dir, hostNames);
  const before = read('fullchain.pem');
  expect(ensureCertificate(dir, hostNames, Date.now() + 28 * day)).toBe(false);
  expect(read('fullchain.pem')).toBe(before);
});

test.each([
  ['expired', () => Date.now() + 31 * day],
  ['about to expire', () => Date.now() + 29.5 * day],
])('replaces a certificate that is %s, with its key', (_, now) => {
  ensureCertificate(dir, hostNames);
  const before = read('fullchain.pem');
  expect(ensureCertificate(dir, hostNames, now())).toBe(true);
  expect(read('fullchain.pem')).not.toBe(before);
  const cert = new X509Certificate(read('fullchain.pem'));
  expect(cert.checkPrivateKey(createPrivateKey(read('privkey.pem')))).toBe(true);
});

test('replaces an unreadable certificate, and one without its key', () => {
  ensureCertificate(dir, hostNames);
  Fs.writeFileSync(Path.join(dir, 'fullchain.pem'), 'not a certificate');
  expect(ensureCertificate(dir, hostNames)).toBe(true);
  Fs.rmSync(Path.join(dir, 'privkey.pem'));
  expect(ensureCertificate(dir, hostNames)).toBe(true);
  expect(ensureCertificate(dir, hostNames)).toBe(false);
});
