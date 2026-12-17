import Tcp from '../plugins/tcp';
import { scoreAgainst } from './testPlugins';

const windows = { userAgentId: 'windows-11--chrome-158-0', data: { ttl: 128, windowSize: 64240 } };

test('a TTL or TCP window the operating system does not use fails', () => {
  expect(scoreAgainst(Tcp, 'tcp', [windows], windows)).toEqual([]);

  // Linux's TTL and window, sent with a Windows user agent
  const linux = { ...windows, data: { ttl: 64, windowSize: 29200 } };
  const flags = scoreAgainst(Tcp, 'tcp', [windows], linux);
  expect(flags.map(x => [x.checkId, x.humanScore])).toEqual([
    ['time-to-live:ExpectedValueCheck', 0],
    ['window-sizes:ExpectedValuesCheck', 0],
  ]);
});

test('Mac user agents expect a TTL of 64', () => {
  const mac = { userAgentId: 'mac-os-15--chrome-158-0', data: { ttl: 64, windowSize: 65535 } };
  expect(scoreAgainst(Tcp, 'tcp', [mac], mac)).toEqual([]);
  const flags = scoreAgainst(Tcp, 'tcp', [mac], { ...mac, data: { ttl: 128, windowSize: 65535 } });
  expect(flags.map(x => x.checkId)).toEqual(['time-to-live:ExpectedValueCheck']);
});
