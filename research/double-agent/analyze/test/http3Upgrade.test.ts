import Http3Upgrade from '../plugins/http3-upgrade';
import { scoreAgainst } from './testPlugins';

const userAgentId = 'windows-11--chrome-158-0';
const profile = (https: any): any => ({ userAgentId, data: { https } });

test('a browser that never tries HTTP/3 fails against one that did', () => {
  const reference = profile({ attempted: true, quicVersion: '00000001' });
  expect(scoreAgainst(Http3Upgrade, 'http3-upgrade', [reference], reference)).toEqual([]);
  expect(
    scoreAgainst(Http3Upgrade, 'http3-upgrade', [reference], profile({ attempted: false })).map(
      x => x.checkId,
    ),
  ).toEqual(['h3.attempted:BooleanCheck', 'h3.quicVersion:StringCheck']);
});

test('distinguishes absence in a reference from an unexpected value', () => {
  const yes = profile({ attempted: true, quicVersion: '00000001' });
  const no = profile({ attempted: false });
  expect(scoreAgainst(Http3Upgrade, 'http3-upgrade', [yes, no], no)).toEqual([]);
  expect(
    scoreAgainst(
      Http3Upgrade,
      'http3-upgrade',
      [yes, no],
      profile({ attempted: true, quicVersion: 'other' }),
    ),
  ).toHaveLength(1);
});
