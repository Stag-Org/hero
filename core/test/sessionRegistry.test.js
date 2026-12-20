"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const DefaultSessionRegistry_1 = require("../dbs/DefaultSessionRegistry");
let dir;
beforeEach(() => {
    dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-session-registry-'));
});
afterEach(() => Fs.rmSync(dir, { recursive: true, force: true }));
describe('DefaultSessionRegistry', () => {
    it('closes a session database that a reader still held when its session closed (#201)', async () => {
        const registry = new DefaultSessionRegistry_1.default(dir);
        const writer = registry.create('recycled-session');
        // a reader (Time Travel's DomStateGenerator) holds the live session's database
        const reader = await registry.retain('recycled-session');
        expect(reader).toBe(writer);
        // the session closes: the database is reopened read-only for the reader
        await registry.close('recycled-session', false);
        expect(reader.isOpen).toBe(true);
        expect(reader.readonly).toBe(true);
        expect(reader.frames.mainFrameIds()).toEqual(new Set());
        // then the reader lets go: this used to flush through the closed writer and throw
        await expect(registry.close('recycled-session', false)).resolves.toBeUndefined();
        expect(reader.isOpen).toBe(false);
    });
    it('shuts down while a reader holds a closed session database (#201)', async () => {
        const registry = new DefaultSessionRegistry_1.default(dir);
        registry.create('recycled-session');
        await registry.retain('recycled-session');
        await registry.close('recycled-session', false);
        await expect(registry.shutdown()).resolves.toBeUndefined();
    });
});
//# sourceMappingURL=sessionRegistry.test.js.map