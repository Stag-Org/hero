import certificateCoversHost from '../lib/certificateCoversHost';

test('matches exact names, ignoring case and a trailing dot', () => {
  expect(certificateCoversHost(['example.com'], 'example.com')).toBe(true);
  expect(certificateCoversHost(['Example.COM'], 'example.com.')).toBe(true);
  expect(certificateCoversHost(['example.com'], 'www.example.com')).toBe(false);
  expect(certificateCoversHost(['example.com'], 'example.org')).toBe(false);
});

test('a wildcard covers exactly one label', () => {
  const names = ['*.example.com'];
  expect(certificateCoversHost(names, 'www.example.com')).toBe(true);
  expect(certificateCoversHost(names, 'example.com')).toBe(false);
  expect(certificateCoversHost(names, 'a.b.example.com')).toBe(false);
  expect(certificateCoversHost(names, 'www.example.org')).toBe(false);
  expect(certificateCoversHost(['*.com'], 'example.com')).toBe(false);
});

test('matches IP addresses only against IP names', () => {
  const names = ['127.0.0.1', '::1', 'localhost'];
  expect(certificateCoversHost(names, '127.0.0.1')).toBe(true);
  expect(certificateCoversHost(names, '[::1]')).toBe(true);
  expect(certificateCoversHost(names, '0:0:0:0:0:0:0:1')).toBe(true);
  expect(certificateCoversHost(names, '127.0.0.2')).toBe(false);
  expect(certificateCoversHost(['*.0.0.1'], '127.0.0.1')).toBe(false);
});

test('no names cover nothing', () => {
  expect(certificateCoversHost([], 'example.com')).toBe(false);
  expect(certificateCoversHost(undefined, 'example.com')).toBe(false);
  expect(certificateCoversHost(['example.com'], '')).toBe(false);
});
