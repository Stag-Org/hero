import { Session } from '@stag-org/hero-core';
import MirrorContext from '../lib/MirrorContext';
test('concurrent mirrors do not replace a live session pool entry', async () => {
  const restore = vi.spyOn(Session, 'restoreOptionsFromSessionRecord').mockResolvedValue({} as any);
  const pool = new Map([['live', 'original']]);
  let next = 0;
  const createAgent = ({ id, logger }: any) => {
    const key = id ?? 'agent-' + ++next;
    pool.set(key, 'mirror');
    return { logger, open: async () => ({ close: async () => pool.delete(key) }) };
  };
  try {
    const core = { pool: { createAgent }, corePluginsById: {} } as any;
    const first = await MirrorContext.createFromSessionDb('live', core);
    const second = await MirrorContext.createFromSessionDb('live', core);
    expect(restore).toHaveBeenCalledWith(expect.anything(), 'live', core);
    expect(pool.size).toBe(3);
    await first.close();
    await second.close();
    expect([...pool]).toEqual([['live', 'original']]);
  } finally {
    restore.mockRestore();
  }
});
