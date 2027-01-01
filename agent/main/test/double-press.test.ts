import Interactor from '../lib/Interactor';
import MouseListener from '../lib/MouseListener';

afterEach(() => vi.restoreAllMocks());
function fixture() {
  const events: string[] = [];
  const mouse = {
    position: { x: 1, y: 2 },
    move: vi.fn(),
    down: ({ clickCount }: any) => events.push('down' + clickCount),
    up: ({ clickCount }: any) => events.push('up' + clickCount),
  };
  const frame = { logger: { createChild: () => ({}) }, hooks: {}, page: { mouse } };
  const interactor = new Interactor(frame as any);
  const play = (verify?: () => Promise<any>) =>
    (interactor as any).playInteraction(
      { isResolved: false },
      { command: 'doubleclick', mouseResultVerifier: verify },
    );
  return { play, events, interactor };
}
test.each(['ok', 'replaced', 'missed'])('each press observes a fresh target (%s)', async mode => {
  const { play, events, interactor } = fixture();
  let count = 0;
  vi.spyOn(MouseListener.prototype, 'register').mockImplementation(async () => {
    count += 1;
    events.push('arm' + count);
    return { isVisible: true, isClickable: mode !== 'replaced' || count === 1 };
  });
  vi.spyOn(MouseListener.prototype, 'didTriggerMouseEvent').mockImplementation(async () => {
    events.push('verify' + count);
    return { didClickLocation: count === 1 || mode === 'ok', pageX: 1, pageY: 2 };
  });
  const trigger = await interactor.createMousedownTrigger(12);
  await play(trigger.didTrigger);
  const result = await trigger.didTrigger();
  expect(result.didClickLocation).toBe(mode === 'ok');
  const prefix = ['arm1', 'down1', 'verify1', 'up1', 'arm2'];
  expect(events).toEqual(
    mode === 'replaced' ? [...prefix, 'verify2'] : [...prefix, 'down2', 'verify2', 'up2'],
  );
});
test('a failed first check releases and stops before the second press', async () => {
  const { play, events } = fixture();
  await play(async () => ({ didClickLocation: false }));
  expect(events).toEqual(['down1', 'up1']);
});
test('an unverified double click keeps both click counts', async () => {
  const { play, events } = fixture();
  await play();
  expect(events).toEqual(['down1', 'up1', 'down2', 'up2']);
});
