import { EventEmitter } from 'node:events';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import Frame from '../lib/Frame';
import Interactor from '../lib/Interactor';

test.each([false, true, undefined])(
  'finish typing only on the original route (in-document %s)',
  async inDocument => {
    const typed: string[] = [];
    const frame = Object.assign(new EventEmitter(), {
      events: new EventSubscriber(),
      waitTimeouts: [],
      logger: { createChild: () => ({ warn: vi.fn() }) },
      hooks: {},
      navigationsObserver: { waitForLoad: async () => {} },
      page: { keyboard: {} },
    });
    async function send(char: string) {
      typed.push(char);
      if (typed.length === 1 && inDocument !== undefined)
        frame.emit('frame-navigated', { navigatedInDocument: inDocument });
    }
    Object.assign(frame.page.keyboard, { sendCharacter: send, typeCharacter: send });
    const interactor = new Interactor(frame as unknown as Frame);
    Object.assign(frame, { interactor });
    let completed!: Promise<void>;
    interactor.play = (groups, pending) => {
      completed = (interactor as any)
        .playInteraction(pending, groups[0][0])
        .then(pending.resolve, pending.reject);
    };
    await Frame.prototype.interact.call(frame, [
      { command: 'type', keyboardCommands: [{ string: 'ab' }, { string: 'cd' }] },
    ]);
    await completed;
    expect(typed.join('')).toBe(inDocument === undefined ? 'abcd' : 'a');
    expect(frame.listenerCount('frame-navigated')).toBe(0);
  },
);
