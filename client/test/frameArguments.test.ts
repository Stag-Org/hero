import AwaitedPath from '@stag-org/awaited-dom/base/AwaitedPath';
import { createSuperElement } from '@stag-org/awaited-dom/impl/create';

function makeElement(frame: any, label: string) {
  return createSuperElement(
    new AwaitedPath(null, 'document').addMethod(null, 'querySelector', label),
    { coreFrame: Promise.resolve(frame) },
  );
}

test('rejects node arguments from a different document even when the selectors match', async () => {
  const execJsPath = vi.fn().mockResolvedValue({ value: true });
  const main = { execJsPath, frameId: 1, tabId: 1 };
  const child = { execJsPath, frameId: 2, tabId: 1 };
  const body = makeElement(main, 'body');
  const marker = makeElement(child, '#marker');
  await expect(body.contains(marker)).rejects.toThrow(/frame/);
  await expect(
    body.isSameNode(makeElement({ ...child, frameId: 1, tabId: 2 }, 'body')),
  ).rejects.toThrow(/frame/);
  expect(execJsPath).not.toHaveBeenCalled();
  await expect(body.contains(makeElement(main, '#marker'))).resolves.toBe(true);
  expect(execJsPath).toHaveBeenCalledOnce();
});

test('checks a nested argument before converting or caching its path', async () => {
  const execJsPath = vi.fn().mockResolvedValue({ value: true });
  const main = { execJsPath, frameId: 1 };
  const marker = makeElement({ execJsPath, frameId: 2 }, 'span');
  const nested = createSuperElement(
    new AwaitedPath(null, 'document').addMethod(null, 'evaluate', marker),
    { coreFrame: Promise.resolve(main) },
  );
  const owner = makeElement(main, 'body');
  for (let i = 0; i < 2; i += 1) await expect(owner.contains(nested)).rejects.toThrow(/frame/);
  expect(execJsPath).not.toHaveBeenCalled();
});
