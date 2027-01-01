import SessionClosedOrMissingError from '@stag-org/commons/lib/SessionClosedOrMissingError';

export default class CommandRunner {
  public runFn: () => Promise<any>;
  public shouldRecord = true;

  constructor(
    command: string,
    args: any[],
    targets: { [targetName: string]: ICommandableTarget | null | undefined },
  ) {
    const [targetName, method] = command.split('.');

    if (!targets[targetName]) {
      if (method === 'close' || (targetName === 'Events' && method === 'removeEventListener')) {
        this.runFn = () => Promise.resolve({});
        return;
      }

      if (!Object.prototype.hasOwnProperty.call(targets, targetName))
        throw new Error(`Target for command not available (${targetName}:${method})`);
    }

    const target = targets[targetName];
    if (!target) {
      throw new SessionClosedOrMissingError(
        `The requested command (${command}) references a ${
          targetName[0].toLowerCase() + targetName.slice(1)
        } that is closed or invalid.`,
      );
    }

    if (!target.isAllowedCommand(method)) {
      throw new Error(`Command not allowed (${command}) on ${targetName}`);
    }

    const methods = target as unknown as Record<string, (...fnArgs: any[]) => Promise<any>>;
    this.runFn = async () => {
      if (!this.shouldRecord) {
        return await methods[`___${method}`](...args);
      }
      return await methods[method](...args);
    };
  }
}

export interface ICommandableTarget {
  isAllowedCommand(method: string): boolean;
  shouldWaitForCommandLock?(commandName: string): boolean;
}
