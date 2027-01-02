import ICommandMeta from '@stag-org/hero-interfaces/ICommandMeta';
import { IInteractionGroup } from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import { getKeyboardKey } from '@stag-org/unblocked-specification/agent/interact/IKeyboardLayoutUS';
import { getNodePointerFnName } from '@stag-org/unblocked-specification/agent/browser/IJsPathFunctions';
import ICommandWithResult from '../interfaces/ICommandWithResult';

export default class CommandFormatter {
  public static toString(command: ICommandMeta): string {
    if (!command.args) {
      return `${command.name}()`;
    }
    const args = command.args.filter((x: unknown) => x !== null);
    if (command.name === 'execJsPath') {
      return formatJsPath(args[0]);
    }
    if (command.name === 'interact') {
      const interacts = args.map((x: IInteractionGroup) => {
        return x
          .map(y => {
            const extras: any = {};
            for (const [key, value] of Object.entries(y)) {
              if (
                key === 'mouseButton' ||
                key === 'keyboardDelayBetween' ||
                key === 'delayMillis'
              ) {
                extras[key] = value;
              }
            }
            let pathString = '';
            const path = y.mousePosition ?? y.delayElement ?? y.delayNode;
            if (path) {
              // mouse path
              if (path.length === 2 && typeof path[0] === 'number' && typeof path[1] === 'number') {
                pathString = path.join(',');
              } else {
                pathString = formatJsPath(path);
              }
            } else if (y.keyboardCommands) {
              pathString = y.keyboardCommands
                .map(keys => {
                  const [keyCommand] = Object.keys(keys);
                  const keyValue = (keys as Record<string, any>)[keyCommand];
                  if (keyCommand === 'string') return `"${keyValue}"`;

                  const keyChar = getKeyboardKey(keyValue);
                  if (keyCommand === 'keyPress') return `press: '${keyChar}'`;
                  if (keyCommand === 'up') return `up: '${keyChar}'`;
                  if (keyCommand === 'down') return `down: '${keyChar}'`;
                  return '';
                })
                .join(', ');
            }

            const extrasString = Object.keys(extras).length
              ? `, ${JSON.stringify(extras, null, 2)}`
              : '';
            return `${y.command}( ${pathString}${extrasString} )`;
          })
          .join(', ');
      });
      return interacts.join(';\n');
    }

    if (command.name === 'detachTab') {
      const { url } = args[0];
      return `detachTab(${url})`;
    }

    if (command.name === 'waitForElement') {
      return `waitForElement( ${formatJsPath(args[0])} )`;
    }

    return `${command.name}(${args
      .map((x: unknown) =>
        JSON.stringify(x, (key, value) => {
          if (value instanceof Error) return `Error(${value.message})`;
          return value;
        }),
      )
      .join(', ')})`;
  }

  public static parseResult(meta: ICommandMeta): ICommandWithResult {
    const command: ICommandWithResult = {
      ...meta,
      label: CommandFormatter.toString(meta),
      isError: false,
      result: undefined,
    };

    if (
      meta.result &&
      meta.name === 'takeScreenshot' &&
      !meta.resultType?.toLowerCase().includes('error')
    ) {
      const result = meta.result;
      const imageType = command.label.includes('jpeg') ? 'jpeg' : 'png';
      const base64 = Buffer.isBuffer(result)
        ? result.toString('base64')
        : Array.isArray(result.data)
          ? Buffer.from(result.data).toString('base64')
          : result.__type === 'Buffer64'
            ? result.value
            : result.data;
      command.result = `data:image/${imageType};base64,${base64}`;
      command.resultType = 'image';
    } else if (meta.result && meta.resultType?.toLowerCase().includes('error')) {
      const result = meta.result;

      command.isError = true;
      command.result = result.message;
      if (result.pathState) {
        const { step, index } = result.pathState;
        command.failedJsPathStepIndex = index;
        command.failedJsPathStep = Array.isArray(step)
          ? `${step[0]}(${step.slice(1).map(x => JSON.stringify(x))})`
          : step;
      }
    } else if (meta.resultType && meta.result != null) {
      const result = meta.result;
      command.result = result;
      if (meta.resultType === 'Object' && result.value != null) {
        const resultType = typeof result.value;
        if (
          resultType === 'string' ||
          resultType === 'number' ||
          resultType === 'boolean' ||
          resultType === 'undefined'
        ) {
          command.result = result.value;
        }
      }
      if (result.nodePointer) {
        command.resultNodeIds = [result.nodePointer.id];
        command.resultNodeType = result.nodePointer.type;
        if (result.nodePointer.iterableItems) {
          command.result = result.nodePointer.iterableItems;
        }
        if (result.nodePointer.iterableIsNodePointers) {
          command.resultNodeIds = result.nodePointer.iterableItems.map((x: { id: number }) => x.id);
        }
      } else if (meta.resultType === 'Array' && result.length) {
        if (result.some((x: { nodePointerId?: number } | null) => x?.nodePointerId)) {
          command.resultNodeIds = result
            .map((x: { nodePointerId?: number }) => x?.nodePointerId)
            .filter(Boolean);
        }
      }
    }

    if (!command.resultNodeIds && command.name === 'execJsPath') {
      const [jsPath] = command.args;
      if (typeof jsPath[0] === 'number') command.resultNodeIds = [jsPath[0]];
    }

    if (!command.resultNodeIds && command.name === 'interact') {
      const steps = (command.args ?? []).flat() as IInteractionGroup;
      const position = steps.find(
        step => step?.mousePosition?.length === 1 && typeof step.mousePosition[0] === 'number',
      )?.mousePosition;
      if (position && typeof position[0] === 'number') command.resultNodeIds = [position[0]];
    }

    // we have shell objects occasionally coming back. hide from ui
    if (meta.args?.includes(getNodePointerFnName)) {
      command.result = undefined;
    }
    return command;
  }
}

export function formatJsPath(path: any): string {
  const jsPath = (path ?? [])
    .map((x: any, i: number) => {
      if (i === 0 && typeof x === 'number') {
        return `getNodeById(${x})`;
      }
      if (Array.isArray(x)) {
        if (typeof x[0] === 'string' && x[0].startsWith('__')) return;
        return `${x[0]}(${x.slice(1).map(y => JSON.stringify(y))})`;
      }
      return x;
    })
    .filter(Boolean);

  if (!jsPath.length) return `${path.map(JSON.stringify)}`;

  return `${jsPath.join('.')}`;
}
