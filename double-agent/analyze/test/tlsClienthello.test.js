"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const tls_clienthello_1 = require("../plugins/tls-clienthello");
const CheckGenerator_1 = require("../plugins/tls-clienthello/lib/CheckGenerator");
const Plugin_1 = require("../lib/Plugin");
const testPlugins_1 = require("./testPlugins");
const mac14 = require("./fixtures/tls-clienthello--mac-os-14--chrome-158-0.json");
const mac15 = require("./fixtures/tls-clienthello--mac-os-15--chrome-158-0.json");
// Two real Chrome 158 ClientHellos (BrowserStack Macs), each with its own random extension order
const reference = (0, testPlugins_1.clone)(mac15);
const otherMachine = { ...(0, testPlugins_1.clone)(mac14), userAgentId: reference.userAgentId };
function extensionDecimals(profile) {
    return profile.data.clientHello.extensions.map(x => x.decimal);
}
// Chrome keeps GREASE first and last and shuffles the rest
function shuffled(decimals, seed) {
    const middle = decimals.slice(1, -1);
    for (let i = middle.length - 1; i > 0; i -= 1) {
        const j = (seed * (i + 7)) % (i + 1);
        [middle[i], middle[j]] = [middle[j], middle[i]];
    }
    return [decimals[0], ...middle, decimals[decimals.length - 1]];
}
function withConnections(profile, orders) {
    const result = (0, testPlugins_1.clone)(profile);
    result.data.connections = orders.map(extensions => ({ extensions }));
    return result;
}
test('Chrome 158 from two machines passes each other’s TLS checks', () => {
    expect((0, testPlugins_1.scoreAgainst)(tls_clienthello_1.default, 'tls-clienthello', [reference], otherMachine)).toEqual([]);
    expect((0, testPlugins_1.scoreAgainst)(tls_clienthello_1.default, 'tls-clienthello', [otherMachine], reference).map(x => x.checkId)).toEqual([]);
});
test('an extension order that never changes fails the shuffle check', () => {
    const decimals = extensionDecimals(reference);
    const shuffledReference = withConnections(reference, [
        decimals,
        shuffled(decimals, 3),
        shuffled(decimals, 5),
    ]);
    const realChrome = withConnections(otherMachine, [
        extensionDecimals(otherMachine),
        shuffled(decimals, 11),
        shuffled(decimals, 13),
    ]);
    expect((0, testPlugins_1.scoreAgainst)(tls_clienthello_1.default, 'tls-clienthello', [shuffledReference], realChrome)).toEqual([]);
    const fixedOrder = withConnections(otherMachine, [decimals, decimals, decimals]);
    const flags = (0, testPlugins_1.scoreAgainst)(tls_clienthello_1.default, 'tls-clienthello', [shuffledReference], fixedOrder);
    expect(flags.map(x => x.checkId)).toEqual(['clientHello.extensions.isShuffled:BooleanCheck']);
});
test('an extension the reference does not send is flagged', () => {
    const tested = (0, testPlugins_1.clone)(otherMachine);
    const { extensions } = tested.data.clientHello;
    // padding, before the closing GREASE extension
    extensions.splice(extensions.length - 1, 0, { type: 'padding', decimal: 21, values: [] });
    const flags = (0, testPlugins_1.scoreAgainst)(tls_clienthello_1.default, 'tls-clienthello', [reference], tested);
    expect(flags.map(x => [x.checkName, x.checkId])).toEqual([
        ['StringCheck', 'clientHello.extensions.set:StringCheck'],
        [Plugin_1.extraCheckName, 'clientHello.extensions.decimal:NumberCheck:21:Extra'],
    ]);
});
test('every extension and group Chrome 158 sends has a name', () => {
    const { checks } = new CheckGenerator_1.default((0, testPlugins_1.clone)(reference));
    const labels = checks
        .filter(x => ['clientHello.extensions.decimal', 'clientHello.extensions.supported_groups'].includes(x.meta.path))
        .map(x => x.args[1]);
    expect(labels).toEqual(expect.arrayContaining([
        'encrypted_client_hello',
        'application_settings',
        'trust_anchors',
        'X25519MLKEM768',
    ]));
    expect(labels).not.toContain('UNKNOWN');
    expect(labels).not.toContain(undefined);
});
test('GREASE values compare the same whatever name the parser gave them', () => {
    const renamed = (0, testPlugins_1.clone)(otherMachine);
    const signatureAlgorithms = renamed.data.clientHello.extensions.find(x => x.type === 'signature_algorithms');
    // OpenSSL prints Chrome's GREASE signature algorithm as UNKNOWN; the parser now names it GREASE
    expect(signatureAlgorithms.values[0]).toMatch(/^UNKNOWN \(0x([0-9a-f])a\1a\)$/);
    signatureAlgorithms.values[0] = 'GREASE (0x5a5a)';
    expect((0, testPlugins_1.scoreAgainst)(tls_clienthello_1.default, 'tls-clienthello', [reference], renamed)).toEqual([]);
});
//# sourceMappingURL=tlsClienthello.test.js.map