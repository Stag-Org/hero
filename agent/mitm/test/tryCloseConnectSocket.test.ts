import * as net from 'net';
import MitmProxy from '../lib/MitmProxy';

test('an abandoned CONNECT socket is closed (#212)', () => {
  const socket = new net.Socket();
  const destroy = jest.spyOn(socket, 'destroy');
  const proxy = { serverConnects: new Set([socket]) };
  (MitmProxy.prototype as any).tryCloseConnectSocket.call(proxy, socket);
  expect(destroy).toHaveBeenCalled();
  expect(proxy.serverConnects.size).toBe(0);
});
