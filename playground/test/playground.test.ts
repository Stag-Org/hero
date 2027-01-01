import Hero, { Core } from '../index';

afterAll(() => Core.shutdown());

test('connects to the Core it starts in this process as a trusted connection', async () => {
  const hero = new Hero({ mode: 'browserless' });
  try {
    await expect(hero.sessionId).resolves.toBeTruthy();
    expect(Core.instances).toHaveLength(1);
    const connections = [...Core.instances[0].connections];
    expect(connections).toHaveLength(1);
    expect(connections[0].isTrusted).toBe(true);
  } finally {
    await hero.close();
  }
});

test('only the last browserless client shuts down the playground', async () => {
  const first = new Hero({ mode: 'browserless' });
  const second = new Hero({ mode: 'browserless' });
  try {
    await Promise.all([first.sessionId, second.sessionId]);
    await Promise.all([first.close(), first.close()]);
    expect(Core.instances).toHaveLength(1);
  } finally {
    await second.close();
  }
  expect(Core.instances).toHaveLength(0);
});
