import {
  IInteractionStep,
  InteractionCommand,
  isMousePositionXY,
} from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import Log from '@stag-org/commons/lib/Logger';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import * as rectUtils from '@stag-org/unblocked-agent/lib/rectUtils';
import IInteractionsHelper from '@stag-org/unblocked-specification/agent/interact/IInteractionsHelper';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import HumanEmulator from '../index';

const { log } = Log(module);

const logger = TestLogger.forTest(module);

beforeEach(Helpers.beforeEach);
beforeAll(() => {
  HumanEmulator.maxDelayBetweenInteractions = 0;
  HumanEmulator.maxScrollDelayMillis = 0;
});

describe('typing', () => {
  test('types a single newline for CRLF input', async () => {
    const steps: IInteractionStep[] = [];
    await new HumanEmulator({ logger }).playInteractions(
      [[{ command: InteractionCommand.type, keyboardCommands: [{ string: 'a\r\nb\nc' }] }]],
      async step => {
        steps.push(step);
      },
      {} as any,
    );
    expect(steps.flatMap(step => step.keyboardCommands)).toEqual(
      Array.from('a\nb\nc', string => ({ string })),
    );
  });

  test('should spread out characters based on a wpm range', async () => {
    HumanEmulator.wordsPerMinuteRange = [34, 34];
    const humanEmulator = new HumanEmulator({
      logger,
    });
    const groups = [
      [
        {
          command: InteractionCommand.type,
          keyboardCommands: [{ string: 'Test typing sentence' }],
        },
      ],
    ];
    // @ts-ignore
    const millisPerCharacter = humanEmulator.calculateMillisPerChar(groups);
    expect(millisPerCharacter).toBe(353);

    let count = 0;
    let totalMillis = 0;
    await humanEmulator.playInteractions(
      groups,
      async interactionStep => {
        expect(interactionStep.keyboardKeyupDelay).toBeGreaterThanOrEqual(10);
        expect(interactionStep.keyboardKeyupDelay).toBeLessThanOrEqual(60);

        expect(interactionStep.keyboardDelayBetween).toBeGreaterThanOrEqual(353 - 60 - 353 / 2);
        totalMillis +=
          (interactionStep.keyboardDelayBetween ?? 0) + (interactionStep.keyboardKeyupDelay ?? 0);
        count += 1;
        return;
      },
      null as unknown as IInteractionsHelper,
    );
    const chars = 'Test typing sentence'.length;
    expect(count).toBe(chars);
    const charsPerSecond = totalMillis / 1000 / chars;
    const charsPerMinute = 60 / charsPerSecond;
    const wpm = Math.round(charsPerMinute / 5);
    // should be close to 34 wpm
    expect(Math.abs(34 - wpm)).toBeLessThanOrEqual(10);
  });
});

describe('move', () => {
  test('should break a move into a series of moves', async () => {
    const humanEmulator = new HumanEmulator({
      logger: log as IBoundLog,
    });
    const commands: IInteractionStep[] = [];
    await humanEmulator.playInteractions(
      [
        [
          {
            command: 'move' as IInteractionStep['command'],
            mousePosition: [['document', 'querySelector', 'x']],
          },
        ],
      ],
      async step => {
        commands.push(step);
      },
      createInteractHelper({
        async lookupBoundingRect() {
          return {
            elementTag: 'div',
            height: 10,
            width: 100,
            x: 0,
            y: 800,
          };
        },
      }),
    );

    expect(commands.every(step => step.command === 'move')).toBe(true);
    expect(commands.length).toBeGreaterThanOrEqual(2);
  });
});

describe('scroll', () => {
  test('should break a scroll into a curve', async () => {
    const humanEmulator = new HumanEmulator({ logger });
    const commands: IInteractionStep[] = [];
    // @ts-ignore
    await humanEmulator.scroll(
      {
        command: 'scroll',
        mousePosition: [['document', 'querySelector', 'x']],
      },
      async step => {
        commands.push(step);
      },
      createInteractHelper({
        async lookupBoundingRect() {
          return {
            elementTag: 'div',
            height: 10,
            width: 100,
            x: 0,
            y: 800,
          };
        },
      }),
    );

    expect(commands.length).toBeGreaterThan(1);
  });

  test('should not scroll if over half in screen', async () => {
    const humanEmulator = new HumanEmulator({ logger });
    const commands: IInteractionStep[] = [];
    // @ts-ignore
    await humanEmulator.scroll(
      {
        command: 'scroll',
        mousePosition: [['document', 'querySelector', 'x']],
      },
      async step => {
        commands.push(step);
      },
      createInteractHelper({
        async lookupBoundingRect() {
          return {
            elementTag: 'div',
            height: 200,
            width: 100,
            x: 50,
            y: 499,
          };
        },
      }),
    );

    expect(commands).toHaveLength(0);
  });

  test('should not exceed max pixels per scroll', async () => {
    const humanEmulator = new HumanEmulator({ logger });
    const commands: IInteractionStep[] = [];
    // @ts-ignore
    await humanEmulator.scroll(
      {
        command: 'scroll',
        mousePosition: [['document', 'querySelector', 'x']],
      },
      async step => {
        commands.push(step);
      },
      createInteractHelper({
        async lookupBoundingRect() {
          return {
            elementTag: 'div',
            height: 200,
            width: 100,
            x: 50,
            y: 50000,
          };
        },
      }),
    );

    expect(commands.length).toBeGreaterThan(2);

    // this element never comes into view, so a last step leaves it to the browser
    const scrolls = commands.filter(
      x => x.command === 'scroll' && isMousePositionXY(x.mousePosition),
    );
    for (let i = 0; i < scrolls.length; i += 1) {
      const current = scrolls[i];
      const next = scrolls[i + 1];
      if (current && next) {
        const diff = Math.round(
          Math.abs((next.mousePosition![1] as number) - (current.mousePosition![1] as number)),
        );
        expect(diff).toBeLessThanOrEqual(500);
      }
    }
  });
});

function createInteractHelper(extras: Partial<IInteractionsHelper>): IInteractionsHelper {
  return {
    mousePosition: { x: 25, y: 25 },
    viewportSize: {
      height: 600,
      width: 800,
    },
    async lookupBoundingRect() {
      return {
        elementTag: 'div',
        height: 200,
        width: 100,
        x: 50,
        y: 50000,
      };
    },
    doesBrowserAnimateScrolling: true,
    scrollOffset: Promise.resolve({ x: 0, y: 0 }),
    logger,
    createMousedownTrigger() {
      return Promise.resolve({
        nodeVisibility: { isVisible: true, isClickable: true },
        didTrigger: () => Promise.resolve({ didClickLocation: true } as any),
      });
    },
    reloadJsPath: () => Promise.resolve(undefined),
    ...rectUtils,
    ...extras,
  };
}
test('move preserves explicit coordinates after scroll adjustment', async () => {
  const emulator = new HumanEmulator({ logger: log as IBoundLog });
  const commands: IInteractionStep[] = [];
  await emulator.playInteractions(
    [[{ command: 'move', mousePosition: [25, 50] } as IInteractionStep]],
    async step => {
      commands.push(step);
    },
    createInteractHelper({
      async lookupBoundingRect() {
        return { x: 25, y: 47, width: 1, height: 1 };
      },
      createPointInRect() {
        throw new Error('explicit coordinates need no sampling');
      },
    }),
  );
  expect(commands.at(-1)?.mousePosition).toEqual([25, 47]);
});

test('samples click and move points from the visible part of a partly visible element', async () => {
  const emulator = new HumanEmulator({ logger: log as IBoundLog });
  for (const command of ['click', 'move'] as const) {
    for (let i = 0; i < 50; i += 1) {
      const commands: IInteractionStep[] = [];
      await emulator.playInteractions(
        [[{ command, mousePosition: ['document', ['querySelector', 'x']] }]],
        async step => {
          commands.push(step);
        },
        createInteractHelper({
          // its center is in the 600px tall viewport, so it isn't scrolled
          async lookupBoundingRect() {
            return { elementTag: 'div', x: 50, y: 490, width: 100, height: 200 };
          },
        }),
      );
      const [, y] = commands.at(-1)!.mousePosition as [number, number];
      expect(y).toBeGreaterThanOrEqual(490);
      expect(y).toBeLessThan(600);
    }
  }
});
