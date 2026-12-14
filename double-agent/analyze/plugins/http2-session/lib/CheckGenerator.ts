import IProfile from '@double-agent/collect-http2-session/interfaces/IProfile';
import NumberCheck from '@double-agent/analyze/lib/checks/NumberCheck';
import BooleanCheck from '@double-agent/analyze/lib/checks/BooleanCheck';
import StringCheck from '@double-agent/analyze/lib/checks/StringCheck';

export default class CheckGenerator {
  public readonly checks = [];

  private readonly profile: IProfile;
  private readonly userAgentId: string;

  constructor(profile: IProfile) {
    this.profile = profile;

    const { userAgentId, data } = profile;
    this.userAgentId = userAgentId;

    const sessionCount = new NumberCheck(
      { userAgentId },
      { path: 'sessions' },
      data.sessions.length,
    );
    this.checks.push(sessionCount);

    if (data.sessions.length) {
      const [session] = data.sessions;

      const remoteSettings = session.activity.find(x => x.type === 'remoteSettings');
      if (remoteSettings) {
        for (const [key, value] of Object.entries(remoteSettings.data)) {
          const path = `remoteSettings.${key}`;
          if (typeof value === 'number') {
            this.checks.push(new NumberCheck({ userAgentId }, { path }, value));
          } else if (typeof value === 'boolean') {
            this.checks.push(new BooleanCheck({ userAgentId }, { path }, value));
          }
        }
      }

      const firstStream = session.activity.find(
        x => x.type === 'stream' && x.data.path !== '/favicon.ico',
      );
      if (firstStream) {
        const { weight, flags, priority } = firstStream.data;
        this.checks.push(new NumberCheck({ userAgentId }, { path: `frame.weight` }, weight));
        // Read from the HEADERS frame itself (profiles collected since the frame tap was added)
        if (priority) {
          this.checks.push(
            new NumberCheck({ userAgentId }, { path: `frame.priority.weight` }, priority.weight),
            new NumberCheck(
              { userAgentId },
              { path: `frame.priority.dependency` },
              priority.dependency,
            ),
            new BooleanCheck(
              { userAgentId },
              { path: `frame.priority.exclusive` },
              priority.exclusive,
            ),
          );
        }
        // flag bits, lowest first (RFC 9113 section 6.2)
        const flagOrder = [
          'END_STREAM',
          'RESERVED2',
          'END_HEADERS',
          'PADDED',
          'RESERVED5',
          'PRIORITY',
        ];
        for (let bit = 0; bit < flagOrder.length; bit += 1) {
          const isSet = ((flags as number) & (1 << bit)) !== 0;
          this.checks.push(
            new BooleanCheck({ userAgentId }, { path: `frame.flags.${flagOrder[bit]}` }, isSet),
          );
        }
      }

      const openingFrames = session.activity.find(x => x.type === 'openingFrames');
      if (openingFrames) {
        this.checks.push(
          new StringCheck(
            { userAgentId },
            { path: 'openingFrames' },
            (openingFrames.data as string[]).join(','),
          ),
        );
      }
    }
  }
}
