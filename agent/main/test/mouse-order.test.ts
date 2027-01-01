import Mouse from '../lib/Mouse';
import { Keyboard } from '../lib/Keyboard';
function fixture() {
  const send = vi.fn(async (_method: string, _event: any) => {});
  const device = { send } as any;
  return { mouse: new Mouse(device, new Keyboard(device)), send };
}
test('overlapping input preserves movement order and button state', async () => {
  const { mouse, send } = fixture();
  await Promise.all([
    mouse.move(20, 20),
    mouse.down(),
    mouse.move(80, 80),
    mouse.up(),
    mouse.wheel({ deltaY: 7 }),
  ]);
  expect(send.mock.calls.map(([, e]) => [e.type, e.x, e.y, e.buttons])).toEqual([
    ['mouseMoved', 20, 20, 0],
    ['mousePressed', 20, 20, 1],
    ['mouseMoved', 80, 80, 1],
    ['mouseReleased', 80, 80, 0],
    ['mouseWheel', 80, 80, 0],
  ]);
});
test('a failed move can be retried and a successful duplicate is skipped', async () => {
  const { mouse, send } = fixture();
  send.mockRejectedValueOnce(new Error('move failed'));
  await expect(mouse.move(100, 100)).rejects.toThrow('move failed');
  expect(mouse.position).toEqual({ x: 0, y: 0 });
  await mouse.move(100, 100);
  await mouse.move(100, 100);
  expect(send).toHaveBeenCalledTimes(2);
  expect(mouse.position).toEqual({ x: 100, y: 100 });
});
test('a rejected press leaves the next queued move unpressed', async () => {
  const { mouse, send } = fixture();
  send.mockRejectedValueOnce(new Error('press failed'));
  const [first, second] = await Promise.allSettled([mouse.down(), mouse.move(15, 10)]);
  expect(first.status).toBe('rejected');
  expect(second.status).toBe('fulfilled');
  expect(send.mock.calls[1][1]).toMatchObject({ buttons: 0, button: 'none' });
});
