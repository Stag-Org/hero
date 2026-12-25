import IpLocation from '../plugins/ip-location';
import { scoreAgainst } from './testPlugins';

const userAgentId = 'windows-11--chrome-158-0';
const profile = (https: any): any => ({ userAgentId, data: { https } });

test('a time zone or language from somewhere else fails', () => {
  const reference = profile({ timeZone: 'matches-ip', language: 'matches-ip-country' });
  const flags = (tested: any) =>
    scoreAgainst(IpLocation, 'ip-location', [reference], tested).map(x => x.checkId);
  expect(flags(reference)).toEqual([]);
  expect(flags(profile({ timeZone: 'unknown', language: 'english' }))).toEqual([]);
  expect(flags(profile({ timeZone: 'differs-from-ip', language: 'other' }))).toEqual([
    'ip.timeZone:ExpectedValuesCheck',
    'ip.language:ExpectedValuesCheck',
  ]);
});
