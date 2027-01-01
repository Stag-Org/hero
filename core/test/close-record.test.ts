import { Helpers } from '@stag-org/hero-testing';
import Core, { Session } from '../index';

afterEach(Helpers.afterEach);
afterEach(() => vi.restoreAllMocks());
afterAll(Helpers.afterAll);

async function setup() {
  const core = new Core({});
  Helpers.onClose(core.close);
  await core.start();
  const connection = core.addConnection();
  const { sessionId } = await connection.createSession({ mode: 'browserless' });
  const session = Session.get(sessionId)!;
  return { session, connection, core };
}

import SessionDb from '../dbs/SessionDb';
for (const fail of [false, true])
  test(
    'persist exactly one completion before final database release, hook failure = ' + fail,
    async () => {
      const { session } = await setup();
      const path = session.db.path;
      const id = session.id;
      const finished = vi.fn();
      session.commands.on('finish', finished);
      if (fail) vi.spyOn(session as any, 'willClose').mockRejectedValue(new Error('hook failed'));
      if (fail) await expect(session.close(true)).rejects.toThrow('hook failed');
      else await session.close(true);
      const db = new SessionDb(id, path, { readonly: true, fileMustExist: true });
      try {
        const rows = db.commands.loadHistory().filter(x => x.name === 'close');
        expect(rows).toHaveLength(1);
        expect(rows[0].endDate).toBeGreaterThanOrEqual(rows[0].runStartDate);
        expect(finished).toHaveBeenCalledTimes(1);
        if (fail) expect(rows[0].result).toMatchObject({ message: 'hook failed' });
      } finally {
        db.close();
      }
    },
  );
