import ConnectionFactory from '../connections/ConnectionFactory';

test('passes the configured WebSocket response budget to a remote transport', async () => {
  const connection = ConnectionFactory.createConnection({
    host: 'localhost:1234',
    maxResponseBytes: 123456,
  });
  try {
    expect((connection.transport as any).options.maxResponseBytes).toBe(123456);
  } finally {
    await connection.disconnect();
  }
});
