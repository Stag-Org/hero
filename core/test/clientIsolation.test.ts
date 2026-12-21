import { Helpers } from '@stag-org/hero-testing/index';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import Core, { Session } from '../index';
import ConnectionToHeroClient from '../connections/ConnectionToHeroClient';
import { isValidSessionId } from '../lib/SessionIds';
import { assertNavigationAllowed } from '../lib/NavigationUrls';
import { redactUrlPassword } from '../lib/redactSecrets';

let core: Core;
beforeAll(async () => {
  core = new Core();
  Helpers.onClose(core.close, true);
  await core.start();
});
afterEach(Helpers.afterEach);
afterAll(Helpers.afterAll);

describe('defaults', () => {
  it('only loads plugins registered on Core', () => {
    expect(Core.allowDynamicPluginLoading).toBe(false);
  });

  it('only lets a connection use the sessions it created', () => {
    expect(Core.allowSessionAccessFromAnyConnection).toBe(false);
  });

  it('only stores session databases inside the data directory', () => {
    expect(Core.allowSessionDbDirectoryOutsideDataDir).toBe(false);
  });

  it('takes no launch options from clients', () => {
    expect(Core.allowClientLaunchOptions).toBe(false);
  });

  it('only opens web pages in a tab', () => {
    expect(Core.allowAnyNavigationScheme).toBe(false);
  });
});

describe('session ids', () => {
  it.each(['abcdef', 'A1_b2-C3', 'V1StGXR8_Z5jdHi6B-myT', 'a'.repeat(64)])(
    'accepts %s',
    sessionId => {
      expect(isValidSessionId(sessionId)).toBe(true);
    },
  );

  it.each([
    'abc',
    'a'.repeat(65),
    'abcdef/../../../escaped',
    '../abcdef',
    'abcdef\\..\\x',
    'abcdef.db',
    'abc def',
    'abcdef\n',
  ])('refuses %j', sessionId => {
    expect(isValidSessionId(sessionId)).toBe(false);
  });

  it('refuses to create a session whose id would leave the sessions directory', async () => {
    await expect(
      Session.create({ sessionId: 'abcdef/../../../escaped', sessionPersistence: false }, core),
    ).rejects.toThrow('Unsupported sessionId format');
    expect(Session.get('abcdef/../../../escaped')).toBeFalsy();
  });

  it('refuses to read assets of a session id that is not valid', async () => {
    await expect(core.sessionRegistry.get('../../escaped')).rejects.toThrow(
      'Unsupported sessionId format',
    );
  });
});

describe('session database directory', () => {
  it('stores a session database in a directory inside the data directory', async () => {
    const { session } = await Session.create(
      { sessionDbDirectory: 'custom-sessions', sessionPersistence: false },
      core,
    );
    Helpers.needsClosing.push(session!);
    expect(session.db.path).toBe(Path.join(core.dataDir, 'custom-sessions', `${session.id}.db`));
    expect(Fs.existsSync(session.db.path)).toBe(true);
  });

  it('refuses a directory outside the data directory', async () => {
    const outside = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-outside-'));
    Helpers.onClose(() => Fs.rmSync(outside, { recursive: true, force: true }));

    await expect(Session.create({ sessionDbDirectory: outside }, core)).rejects.toThrow(
      'must be inside Core',
    );
    await expect(
      Session.create({ sessionDbDirectory: Path.join('..', '..', 'escaped') }, core),
    ).rejects.toThrow('must be inside Core');
    expect(Fs.readdirSync(outside)).toHaveLength(0);
  });

  it('refuses a directory that a symlink inside the data directory points outside of', async () => {
    const outside = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-outside-'));
    const link = Fs.mkdtempSync(Path.join(core.dataDir, 'link-'));
    Fs.rmdirSync(link);
    Fs.symlinkSync(outside, link, 'dir');
    Helpers.onClose(() => {
      Fs.unlinkSync(link);
      Fs.rmSync(outside, { recursive: true, force: true });
    });

    const linkName = Path.basename(link);
    await expect(Session.create({ sessionDbDirectory: linkName }, core)).rejects.toThrow(
      'must be inside Core',
    );
    await expect(
      Session.create({ sessionDbDirectory: Path.join(linkName, 'sessions') }, core),
    ).rejects.toThrow('must be inside Core');
    expect(Fs.readdirSync(outside)).toHaveLength(0);
  });

  it('allows other directories when the operator turns it on', async () => {
    const outside = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-outside-'));
    Helpers.onClose(() => Fs.rmSync(outside, { recursive: true, force: true }));
    Core.allowSessionDbDirectoryOutsideDataDir = true;
    try {
      const { session } = await Session.create(
        { sessionDbDirectory: outside, sessionPersistence: false },
        core,
      );
      Helpers.needsClosing.push(session!);
      expect(session.db.path).toBe(Path.join(outside, `${session.id}.db`));
    } finally {
      Core.allowSessionDbDirectoryOutsideDataDir = false;
    }
  });
});

async function connect(options: { trusted?: boolean } = {}): Promise<ConnectionToHeroClient> {
  const connection = core.addConnection(undefined, options);
  Helpers.onClose(() => connection.disconnect());
  await connection.connect();
  return connection;
}

describe('session ownership', () => {
  function sendCommand(
    connection: ConnectionToHeroClient,
    command: string,
    args: any[],
    sessionId: string,
  ): Promise<any> {
    // eslint-disable-next-line @typescript-eslint/dot-notation
    return connection['executeCommand'](command, args, { sessionId }, null as any);
  }

  it('returns a session token only to the connection that creates the session', async () => {
    const connectionA = await connect();
    const meta = await connectionA.createSession({ sessionPersistence: false });
    expect(meta.sessionToken).toMatch(/^[\w-]{32}$/);

    const session = Session.get(meta.sessionId);
    Helpers.needsClosing.push(session!);
    const record = session!.db.session.get();
    expect(record!.sessionTokenHash).toBe(session!.sessionTokenHash);
    expect(record!.sessionTokenHash).not.toContain(meta.sessionToken);
    expect(JSON.stringify(record)).not.toContain(meta.sessionToken);
  });

  it('refuses commands for a session that another connection created', async () => {
    const connectionA = await connect();
    const connectionB = await connect();
    const meta = await connectionA.createSession({ sessionPersistence: false });
    Helpers.needsClosing.push(Session.get(meta.sessionId)!);

    await expect(
      sendCommand(connectionA, 'Session.getTabs', [], meta.sessionId),
    ).resolves.toHaveLength(1);
    await expect(sendCommand(connectionB, 'Session.getTabs', [], meta.sessionId)).rejects.toThrow(
      'This connection did not create session',
    );
  });

  it('lets another connection resume a session only with its token', async () => {
    const connectionA = await connect();
    const connectionB = await connect();
    const meta = await connectionA.createSession({ sessionPersistence: false });
    Helpers.needsClosing.push(Session.get(meta.sessionId)!);

    await expect(connectionB.createSession({ resumeSessionId: meta.sessionId })).rejects.toThrow(
      'was created by another connection',
    );
    await expect(
      connectionB.createSession({ resumeSessionId: meta.sessionId, resumeSessionToken: 'wrong' }),
    ).rejects.toThrow('was created by another connection');

    const resumed = await connectionB.createSession({
      resumeSessionId: meta.sessionId,
      resumeSessionToken: meta.sessionToken,
    });
    expect(resumed.sessionId).toBe(meta.sessionId);
    await expect(
      sendCommand(connectionB, 'Session.getTabs', [], meta.sessionId),
    ).resolves.toBeTruthy();
    // the token is never stored with the session options
    expect(JSON.stringify(Session.get(meta.sessionId)!.options)).not.toContain(meta.sessionToken);
  });

  it("refuses to read another connection's session data without its token", async () => {
    const connectionA = await connect();
    const connectionB = await connect();
    const metaA = await connectionA.createSession();
    const sessionA = Session.get(metaA.sessionId);
    await sessionA!.setSnippet('secret', 'from A', Date.now());
    await sessionA!.close(true);

    const metaB = await connectionB.createSession({ sessionPersistence: false });
    Helpers.needsClosing.push(Session.get(metaB.sessionId)!);
    await expect(
      sendCommand(connectionB, 'Session.getSnippets', [metaA.sessionId, 'secret'], metaB.sessionId),
    ).rejects.toThrow('cannot read session');

    // the connection that created it can still read it after it closed
    const metaA2 = await connectionA.createSession({ sessionPersistence: false });
    Helpers.needsClosing.push(Session.get(metaA2.sessionId)!);
    const snippets = await sendCommand(
      connectionA,
      'Session.getSnippets',
      [metaA.sessionId, 'secret'],
      metaA2.sessionId,
    );
    expect(snippets.map((x: { value: unknown }) => x.value)).toEqual(['from A']);

    // another connection can read it with the token
    const metaB2 = await connectionB.createSession({
      sessionPersistence: false,
      replaySessionId: metaA.sessionId,
      replaySessionToken: metaA.sessionToken,
    });
    Helpers.needsClosing.push(Session.get(metaB2.sessionId)!);
    const replayed = await sendCommand(
      connectionB,
      'Session.getSnippets',
      [metaA.sessionId, 'secret'],
      metaB2.sessionId,
    );
    expect(replayed.map((x: { value: unknown }) => x.value)).toEqual(['from A']);
  });

  describe('a sessionId the client chooses', () => {
    let count = 0;
    function newSessionId(name: string): string {
      count += 1;
      return `${name}-${process.pid}-${Date.now()}-${count}`;
    }

    async function createStoredSession(
      connection: ConnectionToHeroClient,
      sessionId: string,
    ): Promise<{ sessionId: string; sessionToken: string }> {
      const meta = await connection.createSession({ sessionId });
      const session = Session.get(meta.sessionId)!;
      await session.setSnippet('secret', 'from A', Date.now());
      await session.close(true);
      return meta;
    }

    it('creates a new session with that id', async () => {
      const connection = await connect();
      const sessionId = newSessionId('chosen');
      const meta = await connection.createSession({ sessionId, sessionPersistence: false });
      Helpers.needsClosing.push(Session.get(meta.sessionId)!);
      expect(meta.sessionId).toBe(sessionId);
      expect(Session.get(sessionId)!.db.path).toBe(
        Path.join(core.sessionRegistry.defaultDir, `${sessionId}.db`),
      );
    });

    it('reuses the id of a stored session only with its token', async () => {
      const connectionA = await connect();
      const connectionB = await connect();
      const sessionId = newSessionId('stored');
      const metaA = await createStoredSession(connectionA, sessionId);

      await expect(connectionB.createSession({ sessionId })).rejects.toThrow(
        'Pass its sessionToken as sessionToken',
      );
      await expect(
        connectionB.createSession({ sessionId, sessionToken: 'wrong-token' }),
      ).rejects.toThrow('Pass its sessionToken as sessionToken');
      expect(Session.get(sessionId)).toBeFalsy();

      const metaB = await connectionB.createSession({
        sessionId,
        sessionToken: metaA.sessionToken,
      });
      Helpers.needsClosing.push(Session.get(sessionId)!);
      expect(metaB.sessionId).toBe(sessionId);
      // the token is never stored with the session options
      expect(JSON.stringify(Session.get(sessionId)!.options)).not.toContain(metaA.sessionToken);
    });

    it('lets the connection that created a stored session reuse its id', async () => {
      const connection = await connect();
      const sessionId = newSessionId('own');
      await createStoredSession(connection, sessionId);

      const meta = await connection.createSession({ sessionId, sessionPersistence: false });
      Helpers.needsClosing.push(Session.get(sessionId)!);
      expect(meta.sessionId).toBe(sessionId);
    });

    it.each([
      ['while it is built', { userAgent: '~ chrome = 1' }, null],
      ['when its browser fails to launch', {}, 'getBrowser'],
    ] as const)(
      'lets only the connection whose session failed to start %s use its id again',
      async (_stage, failingOptions, failingPoolMethod) => {
        const connectionA = await connect();
        const connectionB = await connect();
        const sessionId = newSessionId('failed');

        // a userAgent no browser matches fails before the session is recorded; a launch failure after
        if (failingPoolMethod) {
          jest
            .spyOn(core.pool, failingPoolMethod)
            .mockRejectedValueOnce(new Error('Simulated launch failure'));
        }
        await expect(connectionA.createSession({ sessionId, ...failingOptions })).rejects.toThrow();
        expect(Session.get(sessionId)).toBeFalsy();
        // the failed session's database stays
        expect(Fs.existsSync(Path.join(core.sessionRegistry.defaultDir, `${sessionId}.db`))).toBe(
          true,
        );

        await expect(connectionB.createSession({ sessionId })).rejects.toThrow(
          'Pass its sessionToken as sessionToken',
        );
        const meta = await connectionA.createSession({ sessionId, sessionPersistence: false });
        Helpers.needsClosing.push(Session.get(sessionId)!);
        expect(meta.sessionId).toBe(sessionId);
      },
    );

    it('lets a trusted connection in the same process reuse the id of a stored session', async () => {
      const connectionA = await connect();
      const sessionId = newSessionId('trusted');
      await createStoredSession(connectionA, sessionId);

      // other connections still need the token
      const untrusted = await connect();
      await expect(untrusted.createSession({ sessionId })).rejects.toThrow(
        'Pass its sessionToken as sessionToken',
      );

      const trusted = await connect({ trusted: true });
      const meta = await trusted.createSession({ sessionId, sessionPersistence: false });
      Helpers.needsClosing.push(Session.get(sessionId)!);
      expect(meta.sessionId).toBe(sessionId);
    });

    it("keeps a trusted connection out of other connections' sessions", async () => {
      const connectionA = await connect();
      const trusted = await connect({ trusted: true });
      const sessionId = newSessionId('trustedreads');
      await createStoredSession(connectionA, sessionId);

      await expect(trusted.createSession({ replaySessionId: sessionId })).rejects.toThrow(
        'was created by another connection',
      );
      await expect(
        trusted.createSession({
          resumeSessionId: sessionId,
          resumeSessionStartLocation: 'sessionStart',
        }),
      ).rejects.toThrow('was created by another connection');

      const live = await connectionA.createSession({ sessionPersistence: false });
      Helpers.needsClosing.push(Session.get(live.sessionId)!);
      await expect(sendCommand(trusted, 'Session.getTabs', [], live.sessionId)).rejects.toThrow(
        'This connection did not create session',
      );
    });

    it('refuses an id or directory that resolves outside the sessions directory', async () => {
      const connection = await connect();
      for (const sessionId of ['../../escaped', 'abcdef/../../../escaped', 'abcdef.db']) {
        await expect(connection.createSession({ sessionId })).rejects.toThrow(
          'Unsupported sessionId format',
        );
      }
      await expect(
        connection.createSession({
          sessionId: newSessionId('outside'),
          sessionDbDirectory: Path.join('..', '..', 'escaped'),
        }),
      ).rejects.toThrow('must be inside Core');
    });

    it('refuses an id whose database path is a stored session, however it is written', async () => {
      const connectionA = await connect();
      const connectionB = await connect();
      const sessionId = newSessionId('samepath');
      await createStoredSession(connectionA, sessionId);

      // the default directory, named as a sessionDbDirectory
      const defaultDir = Path.relative(core.dataDir, core.sessionRegistry.defaultDir);
      for (const sessionDbDirectory of [defaultDir, `./${defaultDir}/../${defaultDir}/`]) {
        await expect(connectionB.createSession({ sessionId, sessionDbDirectory })).rejects.toThrow(
          'Pass its sessionToken as sessionToken',
        );
      }
      // on a file system that ignores case, another case names the same file
      const otherCase = sessionId.toUpperCase();
      if (Fs.existsSync(Path.join(core.sessionRegistry.defaultDir, `${otherCase}.db`))) {
        await expect(connectionB.createSession({ sessionId: otherCase })).rejects.toThrow(
          'Pass its sessionToken as sessionToken',
        );
      }
      expect(Session.get(sessionId)).toBeFalsy();
    });

    it('keeps sessions with one id in two directories apart', async () => {
      const connectionA = await connect();
      const connectionB = await connect();
      const sessionId = newSessionId('twodirs');
      await createStoredSession(connectionA, sessionId);

      // B can store a session with the same id in another directory
      await connectionB.createSession({ sessionId, sessionDbDirectory: 'other-sessions' });
      const sessionB = Session.get(sessionId)!;
      Helpers.needsClosing.push(sessionB);
      expect(sessionB.db.path).toBe(Path.join(core.dataDir, 'other-sessions', `${sessionId}.db`));

      // A still reads its own database for that id
      const metaA2 = await connectionA.createSession({ sessionPersistence: false });
      Helpers.needsClosing.push(Session.get(metaA2.sessionId)!);
      const snippets = await sendCommand(
        connectionA,
        'Session.getSnippets',
        [sessionId, 'secret'],
        metaA2.sessionId,
      );
      expect(snippets.map((x: { value: string }) => x.value)).toEqual(['from A']);

      // and B's session gives B no access to A's
      await sessionB.close(true);
      await expect(connectionB.createSession({ replaySessionId: sessionId })).rejects.toThrow(
        'was created by another connection',
      );
      await expect(
        connectionB.createSession({
          resumeSessionId: sessionId,
          resumeSessionStartLocation: 'sessionStart',
        }),
      ).rejects.toThrow('was created by another connection');
      const metaB2 = await connectionB.createSession({ sessionPersistence: false });
      Helpers.needsClosing.push(Session.get(metaB2.sessionId)!);
      await expect(
        sendCommand(connectionB, 'Session.getSnippets', [sessionId, 'secret'], metaB2.sessionId),
      ).rejects.toThrow('cannot read session');
    });
  });

  it('allows any connection when the operator turns ownership off', async () => {
    const connectionA = await connect();
    const connectionB = await connect();
    const meta = await connectionA.createSession({ sessionPersistence: false });
    Helpers.needsClosing.push(Session.get(meta.sessionId)!);
    Core.allowSessionAccessFromAnyConnection = true;
    try {
      await expect(
        sendCommand(connectionB, 'Session.getTabs', [], meta.sessionId),
      ).resolves.toHaveLength(1);
    } finally {
      Core.allowSessionAccessFromAnyConnection = false;
    }
  });
});

describe('launch options', () => {
  it.each([
    [
      'browserEngine',
      { name: 'chrome', fullVersion: '158.0.0.0', executablePath: '/bin/sh', launchArguments: [] },
    ],
    ['executablePath', '/bin/sh'],
    ['launchArguments', ['--no-sandbox']],
    ['proxyPort', 9],
    ['noChromeSandbox', true],
    ['useRemoteDebuggingPort', true],
    ['allowExternalDriver', true],
  ])('refuses %s from a client', async (key, value) => {
    const connection = await connect();
    await expect(
      connection.createSession({
        mode: 'browserless',
        sessionPersistence: false,
        [key]: value,
      } as ISessionCreateOptions),
    ).rejects.toThrow('HeroCore.allowClientLaunchOptions');
  });

  it('allows them when the operator turns it on', async () => {
    const connection = await connect();
    const options: ISessionCreateOptions = {
      mode: 'browserless',
      sessionPersistence: false,
      noChromeSandbox: true,
    };
    await expect(connection.createSession({ ...options })).rejects.toThrow(
      'HeroCore.allowClientLaunchOptions',
    );
    Core.allowClientLaunchOptions = true;
    try {
      const meta = await connection.createSession({ ...options });
      Helpers.needsClosing.push(Session.get(meta.sessionId)!);
    } finally {
      Core.allowClientLaunchOptions = false;
    }
  });

  it.each([
    ['executablePath', '/bin/sh'],
    ['launchArguments', ['--no-sandbox']],
    ['proxyPort', 9],
    ['noChromeSandbox', true],
    ['useRemoteDebuggingPort', true],
    ['allowExternalDriver', true],
  ])('takes %s from a trusted connection in the same process', async (key, value) => {
    const options = {
      mode: 'browserless',
      sessionPersistence: false,
      [key]: value,
    } as ISessionCreateOptions;
    const trusted = await connect({ trusted: true });
    const meta = await trusted.createSession({ ...options });
    const session = Session.get(meta.sessionId)!;
    Helpers.needsClosing.push(session);
    expect(session.options[key as keyof ISessionCreateOptions]).toEqual(value);

    // other connections to the same Core are still refused
    const untrusted = await connect();
    await expect(untrusted.createSession({ ...options })).rejects.toThrow(
      'HeroCore.allowClientLaunchOptions',
    );
  });

  it('takes launch options when a trusted connection resumes a session', async () => {
    const trusted = await connect({ trusted: true });
    const meta = await trusted.createSession({ mode: 'browserless', sessionPersistence: false });
    const session = Session.get(meta.sessionId)!;
    Helpers.needsClosing.push(session);

    const resumed = await trusted.createSession({
      resumeSessionId: meta.sessionId,
      allowExternalDriver: true,
    });
    expect(resumed.sessionId).toBe(meta.sessionId);
    // the browser is already running: it keeps the options it was launched with
    expect(session.options.allowExternalDriver).toBeFalsy();
  });

  it('keeps the launch options a session was created with when it resumes', async () => {
    const connection = await connect();
    const meta = await connection.createSession({ mode: 'browserless', sessionPersistence: false });
    const session = Session.get(meta.sessionId)!;
    Helpers.needsClosing.push(session);

    await expect(
      connection.createSession({ resumeSessionId: meta.sessionId, allowExternalDriver: true }),
    ).rejects.toThrow('HeroCore.allowClientLaunchOptions');
    Core.allowClientLaunchOptions = true;
    try {
      const resumed = await connection.createSession({
        resumeSessionId: meta.sessionId,
        allowExternalDriver: true,
      });
      expect(resumed.sessionId).toBe(meta.sessionId);
    } finally {
      Core.allowClientLaunchOptions = false;
    }
    expect(session.options.allowExternalDriver).toBeFalsy();
    await expect(session.getCdpEndpoint()).rejects.toThrow(
      'Create the session with `allowExternalDriver: true`',
    );
  });

  it('resolves the sessionDbDirectory of a resumed session inside the data directory', async () => {
    const outside = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-outside-'));
    Helpers.onClose(() => Fs.rmSync(outside, { recursive: true, force: true }));
    const connection = await connect();
    const meta = await connection.createSession({ mode: 'browserless', sessionPersistence: false });
    const session = Session.get(meta.sessionId)!;
    Helpers.needsClosing.push(session);

    await expect(
      connection.createSession({ resumeSessionId: meta.sessionId, sessionDbDirectory: outside }),
    ).rejects.toThrow('must be inside Core');
    expect(session.options.sessionDbDirectory).toBeUndefined();

    await connection.createSession({
      resumeSessionId: meta.sessionId,
      sessionDbDirectory: 'resumed-sessions',
    });
    expect(session.options.sessionDbDirectory).toBe(Path.join(core.dataDir, 'resumed-sessions'));
  });
});

describe('navigation', () => {
  it.each([
    'https://example.org/',
    'http://127.0.0.1:1/x',
    'data:text/html,<h1>hi</h1>',
    'about:blank',
  ])('opens %s', url => {
    expect(() => assertNavigationAllowed(url)).not.toThrow();
  });

  it.each([
    'file:///etc/hosts',
    'FILE:///etc/hosts',
    ' file:///etc/hosts',
    'view-source:https://example.org/',
    'chrome://version',
    'javascript:void(0)',
    'blob:https://example.org/6d1c1f52-8d4b-4bb5-b4d4-0b9d1c1f52aa',
    'about:version',
  ])('refuses %s', url => {
    expect(() => assertNavigationAllowed(url)).toThrow('HeroCore.allowAnyNavigationScheme');
  });

  it('opens other urls when the operator turns it on', () => {
    Core.allowAnyNavigationScheme = true;
    try {
      expect(() => assertNavigationAllowed('file:///etc/hosts')).not.toThrow();
    } finally {
      Core.allowAnyNavigationScheme = false;
    }
  });

  it('refuses to open a file in a tab', async () => {
    const connection = await connect();
    const meta = await connection.createSession({ sessionPersistence: false });
    Helpers.needsClosing.push(Session.get(meta.sessionId)!);

    // eslint-disable-next-line @typescript-eslint/dot-notation
    const goto = connection['executeCommand'](
      'Tab.goto',
      ['file:///etc/hosts'],
      { sessionId: meta.sessionId, tabId: meta.tabId!, frameId: meta.frameId! },
      null as any,
    );
    await expect(goto).rejects.toThrow('A tab opens only http, https, data and about:blank urls');
    expect(Session.getTab({ sessionId: meta.sessionId, tabId: meta.tabId! })!.url).not.toMatch(
      /^file:/,
    );
  });

  it('refuses to open a file in a tab for a trusted connection too', async () => {
    const connection = await connect({ trusted: true });
    const meta = await connection.createSession({ sessionPersistence: false });
    Helpers.needsClosing.push(Session.get(meta.sessionId)!);

    // eslint-disable-next-line @typescript-eslint/dot-notation
    const goto = connection['executeCommand'](
      'Tab.goto',
      ['file:///etc/hosts'],
      { sessionId: meta.sessionId, tabId: meta.tabId!, frameId: meta.frameId! },
      null as any,
    );
    await expect(goto).rejects.toThrow('A tab opens only http, https, data and about:blank urls');
  });

  it('refuses a user profile whose storage is for a file', async () => {
    const connection = await connect();
    const sessionId = 'storage-for-a-file';
    Helpers.onClose(() => Session.get(sessionId)?.close(true));
    await expect(
      connection.createSession({
        sessionId,
        sessionPersistence: false,
        userProfile: {
          storage: {
            'file:///etc/hosts': {
              localStorage: [['key', 'value']],
              sessionStorage: [],
              indexedDB: [],
            },
          },
        },
      }),
    ).rejects.toThrow('A tab opens only http, https, data and about:blank urls');
  });
});

describe('browser pool', () => {
  it("keeps Core's limit on concurrent sessions when a client asks for another", async () => {
    const maxConcurrentAgents = core.pool.maxConcurrentAgents;
    try {
      const connectionA = core.addConnection();
      Helpers.onClose(() => connectionA.disconnect());
      for (const maxConcurrentClientCount of [-1, 0, 1, maxConcurrentAgents + 5]) {
        await expect(connectionA.connect({ maxConcurrentClientCount })).resolves.toEqual({
          maxConcurrency: maxConcurrentAgents,
        });
        expect(core.pool.maxConcurrentAgents).toBe(maxConcurrentAgents);
      }

      // another connection still gets a session
      const connectionB = core.addConnection();
      Helpers.onClose(() => connectionB.disconnect());
      await connectionB.connect();
      const meta = await connectionB.createSession({ sessionPersistence: false });
      Helpers.needsClosing.push(Session.get(meta.sessionId)!);
      expect(meta.sessionId).toBeTruthy();
    } finally {
      core.pool.maxConcurrentAgents = maxConcurrentAgents;
    }
  });
});

describe('secrets', () => {
  it.each([
    ['http://user:secret@proxy.example:8080', 'http://user:redacted@proxy.example:8080'],
    ['socks5://user:secret@10.0.0.1:1080', 'socks5://user:redacted@10.0.0.1:1080'],
    ['https://user:secret@proxy.example/', 'https://user:redacted@proxy.example/'],
    ['http://proxy.example:8080', 'http://proxy.example:8080'],
    ['http://user@proxy.example:8080', 'http://user@proxy.example:8080'],
  ])('redacts the password of %s', (url, expected) => {
    expect(redactUrlPassword(url)).toBe(expected);
  });

  it('does not store a proxy password with the session', async () => {
    const { session } = await Session.create(
      {
        upstreamProxyUrl: 'http://user:proxy-password-123@127.0.0.1:9',
        upstreamProxyIpMask: { publicIp: '10.0.0.1', proxyIp: '10.0.0.2' },
        sessionPersistence: false,
      },
      core,
    );
    Helpers.needsClosing.push(session!);
    // the session itself still uses the full url
    expect(session.options.upstreamProxyUrl).toBe('http://user:proxy-password-123@127.0.0.1:9');

    const record = session.db.session.get();
    expect(record!.createSessionOptions.upstreamProxyUrl).toBe('http://user:redacted@127.0.0.1:9');
    expect(JSON.stringify(record)).not.toContain('proxy-password-123');
    const meta = await session.getHeroMeta();
    expect(meta.upstreamProxyUrl).toBe('http://user:redacted@127.0.0.1:9');
  });
});
