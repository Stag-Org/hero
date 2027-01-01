import AwaitedPath from '@stag-org/awaited-dom/base/AwaitedPath';
import { getState } from '@stag-org/awaited-dom/base/super-klasses/SuperElement';
import { createOffscreenCanvas } from '@stag-org/awaited-dom/impl/create';
import { Helpers, Hero } from '@stag-org/hero-testing';

let hero: Hero;
beforeAll(async () => {
  const server = await Helpers.runKoaServer();
  server.get('/values', ctx => {
    ctx.body = `<html><body><div style="width:120px">test</div>
    <video><track label="English" kind="subtitles"></video>
    <section autocapitalize="words"><span id="01"></span><span></span></section>
    <canvas width="2" height="2"></canvas><input type=number required><input type=file>
    <script>
      const data = new DataTransfer();
      data.items.add(new File(['abcd'], 'test.txt'));
      document.querySelector('input[type=file]').files = data.files;
    </script>
  </body></html>`;
  });
  hero = new Hero();
  await hero.goto(server.baseUrl + '/values');
  await hero.waitForLoad('AllContentLoaded');
});
afterAll(async () => {
  await hero?.close();
  await Helpers.afterAll();
});

test('returns a rect wrapper with promise properties and toJSON', async () => {
  const rect = await hero.querySelector('div').getBoundingClientRect();
  await expect(rect.width).resolves.toBe(120);
  expect((await rect.toJSON()).width).toBe(120);
});
test('retains rect list indexing and iteration', async () => {
  const rects = await hero.querySelector('div').getClientRects();
  expect(await rects.length).toBe(1);
  expect(await rects.item(0).width).toBe(120);
  expect(await [...rects][0].width).toBe(120);
});
test('transports NaN for an empty numeric input', async () => {
  expect(await hero.querySelector('input').valueAsNumber).toBeNaN();
});
test('preserves inherited validity flags', async () => {
  const validity = await hero.querySelector('input').validity;
  expect(validity).toMatchObject({ valid: false, valueMissing: true, badInput: false });
});
test('a sliced file remains a Blob with readable content', async () => {
  const file = hero.querySelector('input[type=file]').files.item(0);
  const part = await file.slice(1, 3, 'text/plain');
  expect(await part.type).toBe('text/plain');
  expect(await part.size).toBe(2);
  expect(await part.text()).toBe('bc');
  expect(Array.from(new Uint8Array(await part.arrayBuffer()))).toEqual([98, 99]);
});

test('tracks the resolved Blob returned by an async canvas conversion', async () => {
  await hero.getJsValue(`
    window.testCanvas = document.querySelector('canvas').transferControlToOffscreen();
    window.testCanvas.getContext('2d');
    true
  `);
  const canvas = createOffscreenCanvas(
    new AwaitedPath(null, 'window', 'testCanvas'),
    getState(hero.querySelector('canvas')).awaitedOptions,
  );
  const blob = await canvas.convertToBlob();
  expect(await blob.type).toBe('image/png');
  expect(await blob.size).toBeGreaterThan(0);
});

test('DOM constants and named collection properties survive composition', async () => {
  const section = hero.querySelector('section');
  expect(section.ELEMENT_NODE).toBe(await section.nodeType);
  expect(await section.autoCapitalize).toBe('words');
  expect(await (section.children as any)['01'].id).toBe('01');
  const list = section.querySelectorAll('span');
  const first = await list;
  const iterator = first[Symbol.iterator]();
  expect(Array.from(first)).toHaveLength(2);
  expect(iterator.next().done).toBe(false);
  await list.forEach((_value, index, parent) => {
    expect(parent).toBe(list);
    expect(parent[index]).toBeDefined();
  });
});
test('returns text track properties', async () => {
  expect(await hero.querySelector('track').track).toMatchObject({
    kind: 'subtitles',
    label: 'English',
    mode: 'disabled',
  });
});
