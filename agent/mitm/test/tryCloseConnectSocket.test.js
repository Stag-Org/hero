"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const net = require("net");
const MitmProxy_1 = require("../lib/MitmProxy");
test('an abandoned CONNECT socket is closed (#212)', () => {
    const socket = new net.Socket();
    const destroy = jest.spyOn(socket, 'destroy');
    const proxy = { serverConnects: new Set([socket]) };
    MitmProxy_1.default.prototype.tryCloseConnectSocket.call(proxy, socket);
    expect(destroy).toHaveBeenCalled();
    expect(proxy.serverConnects.size).toBe(0);
});
//# sourceMappingURL=tryCloseConnectSocket.test.js.map