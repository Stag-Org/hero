import { Helpers } from '@ulixee/hero-testing/index';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import Core, { Session } from '../index';
import { isValidSessionId } from '../lib/SessionIds';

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

  it('only stores session databases inside the data directory', () => {
    expect(Core.allowSessionDbDirectoryOutsideDataDir).toBe(false);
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
    Helpers.needsClosing.push(session);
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

  it('allows other directories when the operator turns it on', async () => {
    const outside = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-outside-'));
    Helpers.onClose(() => Fs.rmSync(outside, { recursive: true, force: true }));
    Core.allowSessionDbDirectoryOutsideDataDir = true;
    try {
      const { session } = await Session.create(
        { sessionDbDirectory: outside, sessionPersistence: false },
        core,
      );
      Helpers.needsClosing.push(session);
      expect(session.db.path).toBe(Path.join(outside, `${session.id}.db`));
    } finally {
      Core.allowSessionDbDirectoryOutsideDataDir = false;
    }
  });
});
