import Http2Session from '../plugins/http2-session';
import { userAgentIdFromProfileDir } from '@double-agent/config/lib/ProfileUtils';
import { scoreAgainst } from './testPlugins';

const userAgentId = 'windows-11--chrome-158-0';

function profile(settings: Record<string, number | boolean>, windowIncrement = 15663105): any {
  return {
    userAgentId,
    data: {
      sessions: [
        {
          id: '1',
          activity: [
            { type: 'remoteSettings', data: { settings } },
            { type: 'connectionWindowUpdate', data: windowIncrement },
          ],
        },
      ],
    },
  };
}

// Two machines that profiled the same user agent and differ in one value
const machineA = profile({ headerTableSize: 65536, initialWindowSize: 6291456 });
const machineB = profile({ headerTableSize: 65536, initialWindowSize: 131072 });

test('a browser that matches either machine passes', () => {
  expect(scoreAgainst(Http2Session, 'http2-session', [machineA, machineB], machineA)).toEqual([]);
  expect(scoreAgainst(Http2Session, 'http2-session', [machineA, machineB], machineB)).toEqual([]);
  // with one machine as the reference, the other's value fails
  expect(
    scoreAgainst(Http2Session, 'http2-session', [machineA], machineB).map(x => x.checkId),
  ).toEqual(['remoteSettings.initialWindowSize:NumberCheck']);
});

test('a value neither machine has fails, once per check', () => {
  const other = profile({ headerTableSize: 65536, initialWindowSize: 65535 });
  const flags = scoreAgainst(Http2Session, 'http2-session', [machineA, machineB], other);
  expect(flags.map(x => x.checkId)).toEqual(['remoteSettings.initialWindowSize:NumberCheck']);
});

test('what every machine has is still required', () => {
  const tested = profile({ headerTableSize: 4096, initialWindowSize: 131072 }, 1000);
  const flags = scoreAgainst(Http2Session, 'http2-session', [machineA, machineB], tested);
  expect(flags.map(x => x.checkId).sort()).toEqual([
    'connectionWindowUpdate:NumberCheck',
    'remoteSettings.headerTableSize:NumberCheck',
  ]);
});

test('profile folders name their machine after an @', () => {
  expect(userAgentIdFromProfileDir('mac-os-15--chrome-158-0@studio')).toBe(
    'mac-os-15--chrome-158-0',
  );
  expect(userAgentIdFromProfileDir('mac-os-15--chrome-158-0')).toBe('mac-os-15--chrome-158-0');
});
