import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { randomUUID } from 'node:crypto';
const source = readFileSync(require.resolve('../bin/hero-mcp'), 'utf8');
function options(connectionToCore: object | undefined, token: string) {
  const start = vi.fn((_options: any) => ({ server: { connect: async () => {} } }));
  const requireModule = (id: string) => {
    if (id === 'fs')
      return { readFileSync: () => JSON.stringify({ heroOptions: { connectionToCore } }) };
    if (id.includes('stdio')) return { StdioServerTransport: class {} };
    return { __esModule: true, default: start };
  };
  runInNewContext(source, {
    require: requireModule,
    exports: {},
    console: {},
    process: {
      argv: ['node', 'hero-mcp', '--config', 'fixture', '--core', 'localhost:1818'],
      env: { HERO_CORE_AUTH_TOKEN: token },
    },
  });
  return start.mock.calls[0][0].heroOptions.connectionToCore;
}
test('the Core host override uses the operator-provided environment when no token is configured', () => {
  const authToken = randomUUID();
  expect(options(undefined, authToken)).toEqual({ host: 'localhost:1818', authToken });
});
test('the host override preserves explicitly configured token and connection options', () => {
  const authToken = randomUUID();
  const configured = { authToken, maxConcurrency: 3 };
  expect(options(configured, randomUUID())).toEqual({ ...configured, host: 'localhost:1818' });
});
