import ITcpProfile from '@double-agent/collect/plugins/tcp/interfaces/IProfile';
import RealUserAgents from '@stag-org/real-user-agents';
import ExpectedValueCheck from '@double-agent/analyze/lib/checks/ExpectedValueCheck';
import ExpectedValuesCheck from '@double-agent/analyze/lib/checks/ExpectedValuesCheck';

export default class CheckGenerator {
  public readonly ttlChecks = [];
  public readonly winChecks = [];
  public readonly optionChecks = [];

  private readonly profile: ITcpProfile;

  constructor(profile: ITcpProfile) {
    this.profile = profile;
    this.extractTtlChecks();
    this.extractWindowSizeChecks();
    this.extractOptionChecks();
  }

  // The SYN's options and their order are the operating system's (p0f and JA4T read them). Only profiles read
  // with tcpdump have them.
  private extractOptionChecks() {
    const { options } = this.profile.data;
    if (!options) return;
    const { userAgentId } = this.profile;
    const { operatingSystemName } = RealUserAgents.extractMetaFromUserAgentId(userAgentId);
    const expected = expectedOptionOrders[operatingSystemName];
    if (!expected) return;
    this.optionChecks.push(
      new ExpectedValueCheck({ userAgentId }, { path: 'syn-options' }, expected, options.join(',')),
    );
  }

  private extractTtlChecks() {
    const { userAgentId } = this.profile;
    const { operatingSystemName } = RealUserAgents.extractMetaFromUserAgentId(userAgentId);
    const expectedValue = expectedTtlValues[operatingSystemName];

    const check = new ExpectedValueCheck(
      { userAgentId },
      { path: 'time-to-live' },
      expectedValue,
      this.profile.data.ttl,
    );
    this.ttlChecks.push(check);
  }

  private extractWindowSizeChecks() {
    const { userAgentId } = this.profile;
    const { operatingSystemName, operatingSystemVersion } =
      RealUserAgents.extractMetaFromUserAgentId(userAgentId);

    let expectedValues = expectedWindowSizes[operatingSystemName];

    if (operatingSystemName === 'windows') {
      const windowsVersion = Number(operatingSystemVersion.split('-', 1)) >= 10 ? '10' : '7';
      expectedValues = expectedWindowSizes[operatingSystemName][windowsVersion];
    }
    if (!expectedValues) {
      console.log('WARN: No expected window sizes found', userAgentId);
    }

    const check = new ExpectedValuesCheck(
      { userAgentId },
      { path: 'window-sizes' },
      expectedValues,
      this.profile.data.windowSize,
    );
    this.winChecks.push(check);
  }
}

const expectedTtlValues = {
  'mac-os': 64,
  linux: 64,
  windows: 128,
};

const expectedWindowSizes = {
  'mac-os': [65535],
  linux: [5840, 29200, 5720],
  windows: {
    7: [8192],
    10: [64240, 65535],
  },
};

// a SYN's TCP options in order, as tcpdump names them. Window scale and MSS vary with the machine and the network.
export const expectedOptionOrders = {
  'mac-os': 'mss,nop,wscale,nop,nop,TS,sackOK,eol',
  linux: 'mss,sackOK,TS,nop,wscale',
  windows: 'mss,nop,wscale,nop,nop,sackOK',
};
