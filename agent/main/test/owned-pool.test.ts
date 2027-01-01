import Agent from '../lib/Agent';
import Pool from '../lib/Pool';

test('both standalone close calls wait for a browser held by the private pool', async () => {
  const agent = new Agent();
  let started!: () => void;
  let release!: () => void;
  const closing = new Promise<void>(resolve => {
    started = resolve;
  });
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  const close = vi.fn(async () => {
    started();
    await gate;
  });
  agent.pool.browsersById.set('owned', { close } as any);
  const settled = vi.fn();
  const first = agent.close().then(settled);
  const second = agent.close().then(settled);
  try {
    await closing;
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(settled).not.toHaveBeenCalled();
  } finally {
    release();
    await Promise.all([first, second]);
  }
  expect(close).toHaveBeenCalledTimes(1);
  expect(settled).toHaveBeenCalledTimes(2);
});

test('closing a pooled agent leaves the caller-owned pool running', async () => {
  const pool = new Pool();
  const close = vi.spyOn(pool, 'close');
  try {
    await pool.createAgent().close();
    expect(close).not.toHaveBeenCalled();
  } finally {
    await pool.close();
  }
});
