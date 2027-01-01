import { isDeepStrictEqual } from 'node:util';
import { ISendToCoreFn } from '@stag-org/hero-interfaces/IClientPlugin';
import ClientPlugin from '@stag-org/hero-plugin-utils/lib/ClientPlugin';
import type Hero from '@stag-org/hero';
import type Tab from '@stag-org/hero/lib/Tab';
import type FrameEnvironment from '@stag-org/hero/lib/FrameEnvironment';
import { IJsWorldOptions } from '@stag-org/hero-interfaces/IJsWorld';
import { IExecuteJsArgs } from './IExecuteJsArgs';

const { name: pluginId } = require('../package.json');

export default class ExecuteJsClientPlugin extends ClientPlugin {
  public static override id = pluginId;
  public static coreDependencyIds = [pluginId];

  public onHero(hero: Hero, sendToCore: ISendToCoreFn): void {
    hero.executeJs = this.executeJs.bind(this, sendToCore);
  }

  public onTab(hero: Hero, tab: Tab, sendToCore: ISendToCoreFn): void {
    tab.executeJs = this.executeJs.bind(this, sendToCore);
  }

  public onFrameEnvironment(
    hero: Hero,
    frameEnvironment: FrameEnvironment,
    sendToCore: ISendToCoreFn,
  ): void {
    frameEnvironment.executeJs = this.executeJs.bind(this, sendToCore);
  }

  // PRIVATE

  // called as executeJs(fn, ...args) or executeJs(options, fn, ...args)
  private async executeJs<T extends any[]>(
    sendToCore: ISendToCoreFn,
    ...fnAndArgs: any[]
  ): Promise<any> {
    let options: IJsWorldOptions = {};
    if (fnAndArgs[0] && typeof fnAndArgs[0] === 'object') {
      options = fnAndArgs.shift() as IJsWorldOptions;
    }
    const [fn, ...args] = fnAndArgs as [string | ((...args: T) => any), ...T];
    if (typeof fn === 'string' && args.length) {
      throw new TypeError('Only function callbacks accept executeJs arguments');
    }
    let fnName = '';
    let fnSerialized = fn as string;
    if (typeof fn !== 'string') {
      const json = JSON.stringify(args);
      if (args.length && !isDeepStrictEqual(JSON.parse(json), args)) {
        throw new TypeError(
          'executeJs arguments must round-trip through JSON without changing value',
        );
      }
      fnName = fn.name;
      fnSerialized = `(${fn.toString()})(${json.slice(1, -1)});`;
    }
    return sendToCore(pluginId, <IExecuteJsArgs>{
      fnName,
      fnSerialized,
      args,
      world: options.world,
    });
  }
}
