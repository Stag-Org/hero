import ITcpProfile from '@double-agent/collect/plugins/tcp/interfaces/IProfile';
import RealUserAgents from '@stag-org/real-user-agents';
import ExpectedValuesCheck from '@double-agent/analyze/lib/checks/ExpectedValuesCheck';

export interface IExpectedTcpValues {
  ttl: number[];
  windowSizes: number[];
  options: string[];
}

/**
 * The TTL, TCP window and SYN options a user agent's operating system sends. What is allowed is what its reference
 * profiles sent plus the operating system's known defaults (#220): the tested profile is scored with the same list,
 * read back from the probes.
 */
export default class CheckGenerator {
  public readonly ttlChecks = [];
  public readonly winChecks = [];
  public readonly optionChecks = [];

  private readonly profile: ITcpProfile;
  private readonly expected: IExpectedTcpValues;

  constructor(profile: ITcpProfile, expected: IExpectedTcpValues) {
    this.profile = profile;
    this.expected = expected;
    this.extractTtlChecks();
    this.extractWindowSizeChecks();
    this.extractOptionChecks();
  }

  // The SYN's options and their order are the operating system's (p0f and JA4T read them). Only profiles read
  // with tcpdump have them.
  private extractOptionChecks() {
    const { options } = this.profile.data;
    if (!options || !this.expected.options.length) return;
    const { userAgentId } = this.profile;
    this.optionChecks.push(
      new ExpectedValuesCheck(
        { userAgentId },
        { path: 'syn-options' },
        this.expected.options,
        options.join(','),
      ),
    );
  }

  private extractTtlChecks() {
    if (!this.expected.ttl.length) return;
    const { userAgentId } = this.profile;
    this.ttlChecks.push(
      new ExpectedValuesCheck(
        { userAgentId },
        { path: 'time-to-live' },
        this.expected.ttl,
        this.profile.data.ttl,
      ),
    );
  }

  private extractWindowSizeChecks() {
    if (!this.expected.windowSizes.length) return;
    const { userAgentId } = this.profile;
    this.winChecks.push(
      new ExpectedValuesCheck(
        { userAgentId },
        { path: 'window-sizes' },
        this.expected.windowSizes,
        this.profile.data.windowSize,
      ),
    );
  }
}

/**
 * The known defaults of the user agent's operating system, plus what the references sent. An operating system
 * outside the table gets only the references' values (no check without any).
 */
export function expectedTcpValues(
  userAgentId: string,
  references: ITcpProfile[] = [],
): IExpectedTcpValues {
  const { operatingSystemName, operatingSystemVersion } =
    RealUserAgents.extractMetaFromUserAgentId(userAgentId);

  let windowSizes: number[] = [];
  const byOs = expectedWindowSizes[operatingSystemName];
  if (Array.isArray(byOs)) windowSizes = byOs;
  else if (byOs) {
    const windowsVersion =
      Number(String(operatingSystemVersion).split('-', 1)[0]) >= 10 ? '10' : '7';
    windowSizes = byOs[windowsVersion] ?? [];
  }
  const ttl = expectedTtlValues[operatingSystemName];
  const options = expectedOptionOrders[operatingSystemName];

  return {
    ttl: union(
      ttl === undefined ? [] : [ttl],
      references.map(x => x.data.ttl),
    ),
    windowSizes: union(
      windowSizes,
      references.map(x => x.data.windowSize),
    ),
    options: union(
      options ? [options] : [],
      references.map(x => x.data.options?.join(',')),
    ),
  };
}

function union<T>(known: T[], seen: T[]): T[] {
  const values = [...known];
  for (const value of seen) {
    if (value !== undefined && value !== null && !values.includes(value)) values.push(value);
  }
  return values;
}

const expectedTtlValues = {
  'mac-os': 64,
  linux: 64,
  windows: 128,
};

// a SYN's TCP window. Current Linux sends 64240 (10 x 1460 MSS rounded); older kernels 29200 or 5840
const expectedWindowSizes = {
  'mac-os': [65535],
  linux: [64240, 29200, 5840, 5720],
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
