import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import TlsServer from '../index';

test.each([true, false])(
  'reports only unexpected listener exits (intentional=%s)',
  async intentional => {
    const certs = resolve(__dirname, '../../../../testing/certs');
    const server = new TlsServer(
      {
        key: readFileSync(resolve(certs, 'key.pem')),
        cert: readFileSync(resolve(certs, 'cert.pem')),
      },
      async () => {},
    );
    const errors = vi.fn();
    server.on('error', errors);
    try {
      await new Promise<void>((resolveStart, reject) =>
        server.listen(0, err => (err ? reject(err) : resolveStart())),
      );
      const child = (server as any).child;
      const exited = once(child, 'exit');
      if (intentional) server.close();
      else child.kill('SIGKILL');
      await exited;
      expect(errors).toHaveBeenCalledTimes(intentional ? 0 : 1);
      if (!intentional) expect(errors.mock.calls[0][0].message).toMatch(/exited unexpectedly/);
    } finally {
      server.close();
    }
  },
);
