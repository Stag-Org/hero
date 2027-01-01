import { IOnClientCommandMeta } from '@stag-org/hero-interfaces/ICorePlugin';
import CorePlugin from '@stag-org/hero-plugin-utils/lib/CorePlugin';
import { mainWorldHint } from '@stag-org/hero-interfaces/IJsWorld';
import { IExecuteJsArgs } from './IExecuteJsArgs';

const { name: pluginId } = require('../package.json');

export default class ExecuteJsCorePlugin extends CorePlugin {
  public static override id = pluginId;

  public async onClientCommand(
    { frame, page }: IOnClientCommandMeta,
    args: IExecuteJsArgs,
  ): Promise<any> {
    const { fnSerialized } = args;
    const world = args.world ?? this.sessionSummary.options?.defaultJsWorld ?? 'isolated';
    frame ??= page.mainFrame;
    let result: any;
    try {
      result = await frame.evaluate<any>(fnSerialized, {
        isolateFromWebPageEnvironment: world !== 'main',
        includeCommandLineAPI: true,
      });
    } catch (thrown) {
      const error = thrown as Error | undefined;
      if (error && world !== 'main' && /ReferenceError/.test(`${error.message}\n${error.stack}`)) {
        error.message = `${error.message} (${mainWorldHint})`;
      }
      throw thrown;
    }

    return result;
  }
}
