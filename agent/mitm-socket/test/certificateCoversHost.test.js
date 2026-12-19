"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const certificateCoversHost_1 = require("../lib/certificateCoversHost");
test('matches exact names, ignoring case and a trailing dot', () => {
    expect((0, certificateCoversHost_1.default)(['example.com'], 'example.com')).toBe(true);
    expect((0, certificateCoversHost_1.default)(['Example.COM'], 'example.com.')).toBe(true);
    expect((0, certificateCoversHost_1.default)(['example.com'], 'www.example.com')).toBe(false);
    expect((0, certificateCoversHost_1.default)(['example.com'], 'example.org')).toBe(false);
});
test('a wildcard covers exactly one label', () => {
    const names = ['*.example.com'];
    expect((0, certificateCoversHost_1.default)(names, 'www.example.com')).toBe(true);
    expect((0, certificateCoversHost_1.default)(names, 'example.com')).toBe(false);
    expect((0, certificateCoversHost_1.default)(names, 'a.b.example.com')).toBe(false);
    expect((0, certificateCoversHost_1.default)(names, 'www.example.org')).toBe(false);
    expect((0, certificateCoversHost_1.default)(['*.com'], 'example.com')).toBe(false);
});
test('matches IP addresses only against IP names', () => {
    const names = ['127.0.0.1', '::1', 'localhost'];
    expect((0, certificateCoversHost_1.default)(names, '127.0.0.1')).toBe(true);
    expect((0, certificateCoversHost_1.default)(names, '[::1]')).toBe(true);
    expect((0, certificateCoversHost_1.default)(names, '0:0:0:0:0:0:0:1')).toBe(true);
    expect((0, certificateCoversHost_1.default)(names, '127.0.0.2')).toBe(false);
    expect((0, certificateCoversHost_1.default)(['*.0.0.1'], '127.0.0.1')).toBe(false);
});
test('no names cover nothing', () => {
    expect((0, certificateCoversHost_1.default)([], 'example.com')).toBe(false);
    expect((0, certificateCoversHost_1.default)(undefined, 'example.com')).toBe(false);
    expect((0, certificateCoversHost_1.default)(['example.com'], '')).toBe(false);
});
//# sourceMappingURL=certificateCoversHost.test.js.map