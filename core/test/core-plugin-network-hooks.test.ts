import { CorePlugin } from '@stag-org/hero-plugin-utils';
import IDnsSettings from '@stag-org/unblocked-specification/agent/net/IDnsSettings';
import ITcpSettings from '@stag-org/unblocked-specification/agent/net/ITcpSettings';
import ITlsSettings from '@stag-org/unblocked-specification/agent/net/ITlsSettings';
import Core, { Session } from '../index';

// docs/plugins/core-plugins.md: a Core plugin alters the objects these hooks receive, for the whole session
test('a Core plugin sets the DNS, TCP and TLS settings of its session', async () => {
  const dnsOverTlsConnection = { host: '127.0.0.1', servername: 'dns.invalid', port: 853 };
  class NetworkPlugin extends CorePlugin {
    static override id = 'network-settings-plugin';
    onDnsConfiguration(settings: IDnsSettings): void {
      settings.dnsOverTlsConnection = dnsOverTlsConnection;
    }
    onTcpConfiguration(settings: ITcpSettings): void {
      settings.tcpTtl = 99;
    }
    onTlsConfiguration(settings: ITlsSettings): void {
      settings.socketsPerOrigin = 2;
    }
  }
  const core = await Core.start();
  core.corePluginsById[NetworkPlugin.id] = NetworkPlugin;
  try {
    const connection = core.addConnection();
    const { sessionId } = await connection.createSession({ mode: 'browserless' });
    const { requestAgent, dns } = Session.get(sessionId)!.mitmRequestSession as any;
    expect(dns.dnsSettings.dnsOverTlsConnection).toEqual(dnsOverTlsConnection);
    expect(requestAgent.socketSession.options.tcpTtl).toBe(99);
    expect(requestAgent.maxConnectionsPerOrigin).toBe(2);
  } finally {
    await core.close();
  }
});
