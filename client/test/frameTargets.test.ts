import Hero from '../index';
import MockConnectionToCore from './_MockConnectionToCore';

function createHero(): Hero {
  const connectionToCore = new MockConnectionToCore(({ command, messageId }) => ({
    responseId: messageId,
    data:
      command === 'Core.createSession'
        ? { tabId: 1, frameId: 1, sessionId: 'test' }
        : command === 'Session.newTab'
          ? { tabId: 2, frameId: 2, sessionId: 'test' }
          : command === 'FrameEnvironment.getChildFrameEnvironment'
            ? { id: 3, parentFrameId: 2 }
            : {},
  }));
  return new Hero({ connectionToCore });
}

test('saved iframe lookup uses the owning tab cache', async () => {
  const hero = createHero();
  try {
    const second = await hero.newTab();
    const iframe = second.document.querySelector('iframe');
    const expected = await second.getFrameEnvironment(iframe);
    expect(expected).toBeTruthy();
    expect((await hero.getFrameEnvironment(iframe)) === expected).toBe(true);
    await expect(hero.activeTab.getFrameEnvironment(iframe)).rejects.toThrow('another tab');
  } finally {
    await hero.close();
  }
});

test('interaction targets from different frames cannot share one command', async () => {
  const hero = createHero();
  try {
    const second = await hero.newTab();
    const a = hero.document.querySelector('button');
    const b = second.document.querySelector('button');
    await expect(hero.interact({ move: a }, { click: b })).rejects.toThrow('same frame');
    await hero.interact({ move: a }, { click: a });
  } finally {
    await hero.close();
  }
});
