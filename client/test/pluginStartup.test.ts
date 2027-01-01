import ClientPlugin from '@stag-org/hero-plugin-utils/lib/ClientPlugin';
import { ISendToCoreFn } from '@stag-org/hero-interfaces/IClientPlugin';
import Hero from '../index';
import MockConnectionToCore from './_MockConnectionToCore';

test('plugin methods can make the first call and onHero precedes tab hooks', async () => {
  const hooks: string[] = [];
  class Hello extends ClientPlugin {
    static override readonly id = 'hello';
    onHero(target: Hero, send: ISendToCoreFn): void {
      hooks.push('hero');
      Object.assign(target, { hello: (name: string) => send(this.id, name) });
    }
    onTab(): void {
      hooks.push('tab');
    }
  }
  class Second extends ClientPlugin {
    static override readonly id = 'second';
    onHero(): void {
      hooks.push('second');
    }
  }
  const connectionToCore = new MockConnectionToCore(({ command, messageId, args }) => ({
    responseId: messageId,
    data:
      command === 'Core.createSession'
        ? { tabId: 1, sessionId: 'one' }
        : command === 'Tab.runPluginCommand'
          ? args
          : {},
  }));
  const hero = new Hero({ connectionToCore }) as Hero & { hello(name: string): Promise<string[]> };
  try {
    hero.use(Hello);
    hero.use(Second);
    expect(connectionToCore.outgoingSpy).not.toHaveBeenCalled();
    expect(hooks).toEqual(['hero', 'second']);
    await expect(hero.hello('World')).resolves.toEqual(['hello', ['World']]);
    await hero.connect();
    expect(hooks).toEqual(['hero', 'second', 'tab']);
    expect(() => hero.use(Second)).toThrow(/before/);
  } finally {
    await hero.close();
    await connectionToCore.disconnect();
  }
});
