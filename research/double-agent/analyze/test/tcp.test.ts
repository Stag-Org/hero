import Tcp from '../plugins/tcp';
import { scoreAgainst } from './testPlugins';

const windows = { userAgentId: 'windows-11--chrome-158-0', data: { ttl: 128, windowSize: 64240 } };

test('a TTL or TCP window the operating system does not use fails', () => {
  expect(scoreAgainst(Tcp, 'tcp', [windows], windows)).toEqual([]);

  // Linux's TTL and window, sent with a Windows user agent
  const linux = { ...windows, data: { ttl: 64, windowSize: 29200 } };
  const flags = scoreAgainst(Tcp, 'tcp', [windows], linux);
  expect(flags.map(x => [x.checkId, x.humanScore])).toEqual([
    ['time-to-live:ExpectedValuesCheck', 0],
    ['window-sizes:ExpectedValuesCheck', 0],
  ]);
});

test('Mac user agents expect a TTL of 64', () => {
  const mac = { userAgentId: 'mac-os-15--chrome-158-0', data: { ttl: 64, windowSize: 65535 } };
  expect(scoreAgainst(Tcp, 'tcp', [mac], mac)).toEqual([]);
  const flags = scoreAgainst(Tcp, 'tcp', [mac], { ...mac, data: { ttl: 128, windowSize: 65535 } });
  expect(flags.map(x => x.checkId)).toEqual(['time-to-live:ExpectedValuesCheck']);
});

test('SYN options in another operating system order fail', () => {
  const options = ['mss', 'nop', 'wscale', 'nop', 'nop', 'sackOK'];
  const windows = {
    userAgentId: 'windows-11--chrome-158-0',
    data: { ttl: 128, windowSize: 64240, options, mss: 1460, windowScale: 8 },
  };
  expect(scoreAgainst(Tcp, 'tcp', [windows], windows)).toEqual([]);

  const linux = {
    ...windows,
    data: { ...windows.data, options: ['mss', 'sackOK', 'TS', 'nop', 'wscale'] },
  };
  expect(scoreAgainst(Tcp, 'tcp', [windows], linux).map(x => x.checkId)).toEqual([
    'syn-options:ExpectedValuesCheck',
  ]);

  // references read before tcpdump have no options, so there's nothing to compare yet
  const older = { ...windows, data: { ttl: 128, windowSize: 64240 } };
  expect(scoreAgainst(Tcp, 'tcp', [older], linux)).toEqual([]);
});

test("current Linux's window passes, and what the reference sent is allowed (#220)", () => {
  const linux = { userAgentId: 'linux--chrome-158-0', data: { ttl: 64, windowSize: 64240 } };
  expect(scoreAgainst(Tcp, 'tcp', [linux], linux)).toEqual([]);

  // a Mac reference whose machine sent a window outside the defaults
  const mac = { userAgentId: 'mac-os-15--chrome-158-0', data: { ttl: 64, windowSize: 131072 } };
  expect(scoreAgainst(Tcp, 'tcp', [mac], mac)).toEqual([]);
  // the defaults still pass, and anything else still fails
  expect(scoreAgainst(Tcp, 'tcp', [mac], { ...mac, data: { ttl: 64, windowSize: 65535 } })).toEqual(
    [],
  );
  expect(
    scoreAgainst(Tcp, 'tcp', [mac], { ...mac, data: { ttl: 64, windowSize: 29200 } }).map(
      x => x.checkId,
    ),
  ).toEqual(['window-sizes:ExpectedValuesCheck']);
});

test('an operating system outside the table is scored against its references only (#220)', () => {
  const other = { userAgentId: 'chrome-os-15--chrome-158-0', data: { ttl: 64, windowSize: 65535 } };
  expect(scoreAgainst(Tcp, 'tcp', [other], other)).toEqual([]);
  expect(
    scoreAgainst(Tcp, 'tcp', [other], { ...other, data: { ttl: 128, windowSize: 65535 } }).map(
      x => x.checkId,
    ),
  ).toEqual(['time-to-live:ExpectedValuesCheck']);
});

test('a profile captured without SYN options (pcap) is not scored on them', () => {
  const options = ['mss', 'nop', 'wscale', 'nop', 'nop', 'sackOK'];
  const withOptions = { ...windows, data: { ...windows.data, options } };
  expect(scoreAgainst(Tcp, 'tcp', [withOptions], windows)).toEqual([]);
});
