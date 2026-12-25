import chromeEngines from '../lib/chromeEngines';

// A namespace import of the versions list, a JSON array, compiles to a copy without the Array methods under the
// module settings since alpha.41, so the generator threw "filter is not a function" (#374)
test('lists the stable Chrome versions from 115 on', () => {
  const engines = chromeEngines();
  expect(Array.isArray(engines)).toBe(true);
  expect(engines.length).toBeGreaterThan(0);
  for (const engine of engines) expect(engine.majorVersion).toBeGreaterThanOrEqual(115);
});
