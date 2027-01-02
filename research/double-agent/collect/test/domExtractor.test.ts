import * as vm from 'vm';
import loadDomExtractorScript from '../plugins/browser-dom-environment/lib/loadDomExtractorScript';

// Runs the extractor on a global object that has what a worker has: EventTarget, but no HTMLElement
async function extract(script: string): Promise<any> {
  const context = vm.createContext({ setTimeout, clearTimeout, EventTarget });
  const json = await vm.runInContext(
    `var self = globalThis;
    ${loadDomExtractorScript()};
    new DomExtractor('self').run(${script}, 'self');`,
    context,
  );
  return JSON.parse(json).window;
}

test('dumps what a constructor builds in a worker', async () => {
  const dump = await extract('{ Thing: class Thing { constructor() { this.size = 3; } } }');
  expect(dump.Thing['new()']).toMatchObject({
    _$type: 'constructor',
    _$protos: ['Thing.prototype', 'Object.prototype'],
    size: { _$type: 'number', _$value: 3 },
  });
});

test('dumps a static getter that returns its own class as a reference', async () => {
  const dump = await extract('{ Map, Array }');
  expect(dump.Map['Symbol(Symbol.species)']).toBe('REF: self.Map');
  expect(dump.Array['Symbol(Symbol.species)']).toBe('REF: self.Array');
});
