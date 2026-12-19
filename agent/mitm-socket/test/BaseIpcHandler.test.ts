import BaseIpcHandler from '../lib/BaseIpcHandler';

test('keeps a UTF-8 character that is split across IPC reads (#200)', () => {
  const messages: string[] = [];
  const handler = {
    isClosing: false,
    pendingMessage: '',
    pendingChunks: [] as Buffer[],
    handlerName: 'TestIpcHandler',
    logger: { error: () => null },
    handleMessage: (BaseIpcHandler.prototype as any).handleMessage,
    onMessage: (message: string) => messages.push(message),
  };
  const onIpcData = (BaseIpcHandler.prototype as any).onIpcData as (buffer: Buffer) => void;

  const first = JSON.stringify({ id: 1, alpn: 'h2', host: 'bücher.test' });
  const second = JSON.stringify({ id: 2, error: 'émoji 😀' });
  const bytes = Buffer.from(`${first}\n${second}\n`);
  const splitA = Buffer.from(first).indexOf(Buffer.from('ü')) + 1;
  const splitB = bytes.indexOf(Buffer.from('😀')) + 2;
  onIpcData.call(handler, bytes.subarray(0, splitA));
  onIpcData.call(handler, bytes.subarray(splitA, splitB));
  onIpcData.call(handler, bytes.subarray(splitB));

  expect(messages).toEqual([first, second]);
});
