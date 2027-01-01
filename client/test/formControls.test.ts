import AwaitedPath from '@stag-org/awaited-dom/base/AwaitedPath';
import {
  createSuperElement,
  createSuperHTMLElement,
  createSuperNode,
} from '@stag-org/awaited-dom/impl/create';

test('awaiting a form preserves the elements collection behind the form pointer', async () => {
  const execJsPath = vi
    .fn()
    .mockResolvedValueOnce({ nodePointer: { id: 42, type: 'HTMLFormElement' } })
    .mockResolvedValue({ value: 3 });
  const form = await createSuperElement(new AwaitedPath(null, 'form'), {
    coreFrame: Promise.resolve({ execJsPath }),
  });
  expect(await form.elements.length).toBe(3);
  expect(execJsPath.mock.calls[1][0]).toEqual([42, 'elements', 'length']);
});

test.each([createSuperElement, createSuperHTMLElement, createSuperNode])(
  'reads numeric control properties through %s',
  async create => {
    const execJsPath = vi.fn().mockResolvedValue({ value: 'INPUT' });
    const form = create(new AwaitedPath(null, 'form'), {
      coreFrame: Promise.resolve({ execJsPath }),
    });
    expect(await form[0].tagName).toBe('INPUT');
    expect(execJsPath.mock.calls[0][0]).toEqual(['form', '0', 'tagName']);
  },
);
