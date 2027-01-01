import AwaitedPath from '@stag-org/awaited-dom/base/AwaitedPath';
import {
  createCSSStyleDeclaration,
  createDOMTokenList,
  createMediaList,
} from '@stag-org/awaited-dom/impl/create';
import '../lib/SetupAwaitedHandler';

test('numeric indexes expose the same promises as item()', async () => {
  const execJsPath = vi.fn(async ([name, [, index]]) => {
    const values: Record<string, string> = { classes: 'active', style: 'color', media: 'print' };
    return { value: index === 0 ? values[name] : name === 'style' ? '' : null };
  });
  const options = { coreFrame: Promise.resolve({ execJsPath }) };
  const classes = createDOMTokenList(new AwaitedPath(null, 'classes'), options);
  const style = createCSSStyleDeclaration(new AwaitedPath(null, 'style'), options);
  const media = createMediaList(new AwaitedPath(null, 'media'), options);
  const token: Promise<string | null> = classes[0];
  const property: Promise<string> = style[0];
  const medium: Promise<string | null> = media[0];
  await expect(token).resolves.toBe('active');
  await expect(property).resolves.toBe('color');
  await expect(medium).resolves.toBe('print');
  await expect(classes[10]).resolves.toBeNull();
  await expect(style[10]).resolves.toBe('');
  await expect(media[10]).resolves.toBeNull();
});
