import getTcpSettingsForOs from '../lib/utils/getTcpSettingsForOs';

test('Windows 10 and later get Windows TCP settings (#176)', () => {
  expect(getTcpSettingsForOs('windows', { major: '10', minor: '0' })).toEqual({
    ttl: 128,
    windowSize: 64240,
  });
  expect(getTcpSettingsForOs('windows', { major: '11', minor: '0' })).toEqual({
    ttl: 128,
    windowSize: 64240,
  });
  expect(getTcpSettingsForOs('windows', { major: '7', minor: '0' })).toEqual({
    ttl: 128,
    windowSize: 8192,
  });
  expect(getTcpSettingsForOs('mac-os', { major: '15', minor: '0' })).toEqual({
    ttl: 64,
    windowSize: 65535,
  });
});
