import Resolvable from '@stag-org/commons/lib/Resolvable';
import RequestGenerator from '../lib/Request';

it('supports header methods before remote creation finishes', async () => {
  const created = new Resolvable<{ id: number }>();
  const execJsPath = vi.fn().mockResolvedValue({ value: true });
  const Request = RequestGenerator(
    Promise.resolve({ createRequest: () => created.promise, execJsPath } as any),
  );
  const request = new Request('https://example.test/');
  const headers = request.headers;
  const check = headers.has('accept');
  const update = headers.set('x-name', 'one');
  expect(execJsPath).not.toHaveBeenCalled();
  created.resolve({ id: 17 });
  await expect(check).resolves.toBe(true);
  await update;
  expect(execJsPath.mock.calls.map(([path]) => path)).toEqual([
    [17, 'headers', ['has', 'accept']],
    [17, 'headers', ['set', 'x-name', 'one']],
  ]);
  expect(request.headers).toBe(headers);
});

it('propagates creation errors to a pending header read', async () => {
  const failed = new Error('request failed');
  const created = new Resolvable();
  const Request = RequestGenerator(
    Promise.resolve({ createRequest: () => created.promise } as any),
  );
  const request = new Request('https://example.test/');
  const read = request.headers.get('accept');
  created.reject(failed, true);
  await expect(read).rejects.toBe(failed);
});
