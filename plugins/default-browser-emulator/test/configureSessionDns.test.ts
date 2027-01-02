import IDnsSettings from '@stag-org/unblocked-specification/agent/net/IDnsSettings';
import IResolvedEmulationProfile from '../lib/IResolvedEmulationProfile';
import configureSessionDns from '../lib/helpers/configureSessionDns';

test.each([undefined, 9953])('forwards the configured DNS resolver and port %s', port => {
  const settings: IDnsSettings = {};
  const provider = { host: '192.0.2.1', servername: 'resolver.example', port };
  configureSessionDns({ dnsOverTlsProvider: provider } as IResolvedEmulationProfile, settings);
  expect(settings.dnsOverTlsConnection).toEqual({ ...provider, port: port ?? 853 });
  expect(settings.dnsOverTlsConnection).not.toBe(provider);
});

test('an omitted provider leaves existing DNS settings intact', () => {
  const settings = { dnsOverTlsConnection: { host: 'existing.example' } };
  configureSessionDns({} as IResolvedEmulationProfile, settings);
  expect(settings.dnsOverTlsConnection.host).toBe('existing.example');
});
