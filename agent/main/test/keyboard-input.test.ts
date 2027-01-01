import { Keyboard } from '../lib/Keyboard';
import Interactor from '../lib/Interactor';
import Resolvable from '@stag-org/commons/lib/Resolvable';

function fixture() {
  const events: any[] = [];
  const keyboard = new Keyboard({
    send: async (_: string, event: any) => {
      events.push(event);
    },
  } as any);
  return { events, keyboard };
}

test.each(['Shift', 'Control', 'Alt', 'Meta'] as const)(
  'releasing the left %s preserves the right key',
  async modifier => {
    const { events, keyboard } = fixture();
    await keyboard.down((modifier + 'Left') as any);
    await keyboard.down((modifier + 'Right') as any);
    const held = keyboard.modifiers;
    await keyboard.up((modifier + 'Left') as any);
    expect(keyboard.modifiers).toBe(held);
    await keyboard.press('Digit1');
    expect(events[3].modifiers).toBe(held);
    if (modifier === 'Shift') expect(events[3].key).toBe('!');
    await keyboard.up((modifier + 'Right') as any);
    expect(keyboard.modifiers).toBe(0);
  },
);

test.each(['linux', 'win32', 'darwin'])(
  'editing shortcuts follow %s line and page behavior',
  async platform => {
    const before = Object.getOwnPropertyDescriptor(process, 'platform')!;
    const { events, keyboard } = fixture();
    try {
      Object.defineProperty(process, 'platform', { ...before, value: platform });
      for (const key of ['Home', 'End', 'PageUp', 'PageDown'] as const) await keyboard.press(key);
      await keyboard.down('Shift');
      await keyboard.press('Home');
      await keyboard.press('End');
    } finally {
      Object.defineProperty(process, 'platform', before);
    }
    const mac = platform === 'darwin';
    expect([0, 2, 4, 6, 9, 11].map(i => events[i].commands[0])).toEqual(
      mac
        ? [
            'scrollToBeginningOfDocument',
            'scrollToEndOfDocument',
            'scrollPageUp',
            'scrollPageDown',
            'moveToBeginningOfDocumentAndModifySelection',
            'moveToEndOfDocumentAndModifySelection',
          ]
        : [
            'moveToBeginningOfLine',
            'moveToEndOfLine',
            'pageUp',
            'pageDown',
            'moveToBeginningOfLineAndModifySelection',
            'moveToEndOfLineAndModifySelection',
          ],
    );
  },
);
test('a Windows newline produces one Enter without dropping independent newlines', async () => {
  const { events, keyboard } = fixture();
  const interactor = new Interactor({
    page: { keyboard },
    logger: { createChild: () => ({}) },
    hooks: {},
  } as any);
  await (interactor as any).playInteraction(new Resolvable(), {
    command: 'type',
    keyboardCommands: [{ string: 'a\r\nb\nc\rd' }],
  });
  expect(events.filter(event => event.type === 'keyDown' && event.key === 'Enter')).toHaveLength(3);
});

test('uses shifted number row keys for asterisk and plus', () => {
  expect(Keyboard.shiftedCharacterCode('*')).toBe('Digit8');
  expect(Keyboard.shiftedCharacterCode('+')).toBe('Equal');
});
