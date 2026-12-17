"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const index_1 = require("@stag-org/hero-testing/index");
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const index_2 = require("../index");
const SessionIds_1 = require("../lib/SessionIds");
const redactSecrets_1 = require("../lib/redactSecrets");
let core;
beforeAll(async () => {
    core = new index_2.default();
    index_1.Helpers.onClose(core.close, true);
    await core.start();
});
afterEach(index_1.Helpers.afterEach);
afterAll(index_1.Helpers.afterAll);
describe('defaults', () => {
    it('only loads plugins registered on Core', () => {
        expect(index_2.default.allowDynamicPluginLoading).toBe(false);
    });
    it('only lets a connection use the sessions it created', () => {
        expect(index_2.default.allowSessionAccessFromAnyConnection).toBe(false);
    });
    it('only stores session databases inside the data directory', () => {
        expect(index_2.default.allowSessionDbDirectoryOutsideDataDir).toBe(false);
    });
});
describe('session ids', () => {
    it.each(['abcdef', 'A1_b2-C3', 'V1StGXR8_Z5jdHi6B-myT', 'a'.repeat(64)])('accepts %s', sessionId => {
        expect((0, SessionIds_1.isValidSessionId)(sessionId)).toBe(true);
    });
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
        expect((0, SessionIds_1.isValidSessionId)(sessionId)).toBe(false);
    });
    it('refuses to create a session whose id would leave the sessions directory', async () => {
        await expect(index_2.Session.create({ sessionId: 'abcdef/../../../escaped', sessionPersistence: false }, core)).rejects.toThrow('Unsupported sessionId format');
        expect(index_2.Session.get('abcdef/../../../escaped')).toBeFalsy();
    });
    it('refuses to read assets of a session id that is not valid', async () => {
        await expect(core.sessionRegistry.get('../../escaped')).rejects.toThrow('Unsupported sessionId format');
    });
});
describe('session database directory', () => {
    it('stores a session database in a directory inside the data directory', async () => {
        const { session } = await index_2.Session.create({ sessionDbDirectory: 'custom-sessions', sessionPersistence: false }, core);
        index_1.Helpers.needsClosing.push(session);
        expect(session.db.path).toBe(Path.join(core.dataDir, 'custom-sessions', `${session.id}.db`));
        expect(Fs.existsSync(session.db.path)).toBe(true);
    });
    it('refuses a directory outside the data directory', async () => {
        const outside = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-outside-'));
        index_1.Helpers.onClose(() => Fs.rmSync(outside, { recursive: true, force: true }));
        await expect(index_2.Session.create({ sessionDbDirectory: outside }, core)).rejects.toThrow('must be inside Core');
        await expect(index_2.Session.create({ sessionDbDirectory: Path.join('..', '..', 'escaped') }, core)).rejects.toThrow('must be inside Core');
        expect(Fs.readdirSync(outside)).toHaveLength(0);
    });
    it('allows other directories when the operator turns it on', async () => {
        const outside = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-outside-'));
        index_1.Helpers.onClose(() => Fs.rmSync(outside, { recursive: true, force: true }));
        index_2.default.allowSessionDbDirectoryOutsideDataDir = true;
        try {
            const { session } = await index_2.Session.create({ sessionDbDirectory: outside, sessionPersistence: false }, core);
            index_1.Helpers.needsClosing.push(session);
            expect(session.db.path).toBe(Path.join(outside, `${session.id}.db`));
        }
        finally {
            index_2.default.allowSessionDbDirectoryOutsideDataDir = false;
        }
    });
});
describe('session ownership', () => {
    async function connect() {
        const connection = core.addConnection();
        index_1.Helpers.onClose(() => connection.disconnect());
        await connection.connect();
        return connection;
    }
    function sendCommand(connection, command, args, sessionId) {
        // eslint-disable-next-line @typescript-eslint/dot-notation
        return connection['executeCommand'](command, args, { sessionId }, null);
    }
    it('returns a session token only to the connection that creates the session', async () => {
        const connectionA = await connect();
        const meta = await connectionA.createSession({ sessionPersistence: false });
        expect(meta.sessionToken).toMatch(/^[\w-]{32}$/);
        const session = index_2.Session.get(meta.sessionId);
        index_1.Helpers.needsClosing.push(session);
        const record = session.db.session.get();
        expect(record.sessionTokenHash).toBe(session.sessionTokenHash);
        expect(record.sessionTokenHash).not.toContain(meta.sessionToken);
        expect(JSON.stringify(record)).not.toContain(meta.sessionToken);
    });
    it('refuses commands for a session that another connection created', async () => {
        const connectionA = await connect();
        const connectionB = await connect();
        const meta = await connectionA.createSession({ sessionPersistence: false });
        index_1.Helpers.needsClosing.push(index_2.Session.get(meta.sessionId));
        await expect(sendCommand(connectionA, 'Session.getTabs', [], meta.sessionId)).resolves.toHaveLength(1);
        await expect(sendCommand(connectionB, 'Session.getTabs', [], meta.sessionId)).rejects.toThrow('This connection did not create session');
    });
    it('lets another connection resume a session only with its token', async () => {
        const connectionA = await connect();
        const connectionB = await connect();
        const meta = await connectionA.createSession({ sessionPersistence: false });
        index_1.Helpers.needsClosing.push(index_2.Session.get(meta.sessionId));
        await expect(connectionB.createSession({ resumeSessionId: meta.sessionId })).rejects.toThrow('was created by another connection');
        await expect(connectionB.createSession({ resumeSessionId: meta.sessionId, resumeSessionToken: 'wrong' })).rejects.toThrow('was created by another connection');
        const resumed = await connectionB.createSession({
            resumeSessionId: meta.sessionId,
            resumeSessionToken: meta.sessionToken,
        });
        expect(resumed.sessionId).toBe(meta.sessionId);
        await expect(sendCommand(connectionB, 'Session.getTabs', [], meta.sessionId)).resolves.toBeTruthy();
        // the token is never stored with the session options
        expect(JSON.stringify(index_2.Session.get(meta.sessionId).options)).not.toContain(meta.sessionToken);
    });
    it("refuses to read another connection's session data without its token", async () => {
        const connectionA = await connect();
        const connectionB = await connect();
        const metaA = await connectionA.createSession();
        const sessionA = index_2.Session.get(metaA.sessionId);
        await sessionA.setSnippet('secret', 'from A', Date.now());
        await sessionA.close(true);
        const metaB = await connectionB.createSession({ sessionPersistence: false });
        index_1.Helpers.needsClosing.push(index_2.Session.get(metaB.sessionId));
        await expect(sendCommand(connectionB, 'Session.getSnippets', [metaA.sessionId, 'secret'], metaB.sessionId)).rejects.toThrow('cannot read session');
        // the connection that created it can still read it after it closed
        const metaA2 = await connectionA.createSession({ sessionPersistence: false });
        index_1.Helpers.needsClosing.push(index_2.Session.get(metaA2.sessionId));
        const snippets = await sendCommand(connectionA, 'Session.getSnippets', [metaA.sessionId, 'secret'], metaA2.sessionId);
        expect(snippets.map(x => x.value)).toEqual(['from A']);
        // another connection can read it with the token
        const metaB2 = await connectionB.createSession({
            sessionPersistence: false,
            replaySessionId: metaA.sessionId,
            replaySessionToken: metaA.sessionToken,
        });
        index_1.Helpers.needsClosing.push(index_2.Session.get(metaB2.sessionId));
        const replayed = await sendCommand(connectionB, 'Session.getSnippets', [metaA.sessionId, 'secret'], metaB2.sessionId);
        expect(replayed.map(x => x.value)).toEqual(['from A']);
    });
    it('allows any connection when the operator turns ownership off', async () => {
        const connectionA = await connect();
        const connectionB = await connect();
        const meta = await connectionA.createSession({ sessionPersistence: false });
        index_1.Helpers.needsClosing.push(index_2.Session.get(meta.sessionId));
        index_2.default.allowSessionAccessFromAnyConnection = true;
        try {
            await expect(sendCommand(connectionB, 'Session.getTabs', [], meta.sessionId)).resolves.toHaveLength(1);
        }
        finally {
            index_2.default.allowSessionAccessFromAnyConnection = false;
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
        expect((0, redactSecrets_1.redactUrlPassword)(url)).toBe(expected);
    });
    it('does not store a proxy password with the session', async () => {
        const { session } = await index_2.Session.create({
            upstreamProxyUrl: 'http://user:proxy-password-123@127.0.0.1:9',
            upstreamProxyIpMask: { publicIp: '10.0.0.1', proxyIp: '10.0.0.2' },
            sessionPersistence: false,
        }, core);
        index_1.Helpers.needsClosing.push(session);
        // the session itself still uses the full url
        expect(session.options.upstreamProxyUrl).toBe('http://user:proxy-password-123@127.0.0.1:9');
        const record = session.db.session.get();
        expect(record.createSessionOptions.upstreamProxyUrl).toBe('http://user:redacted@127.0.0.1:9');
        expect(JSON.stringify(record)).not.toContain('proxy-password-123');
        const meta = await session.getHeroMeta();
        expect(meta.upstreamProxyUrl).toBe('http://user:redacted@127.0.0.1:9');
    });
});
//# sourceMappingURL=clientIsolation.test.js.map