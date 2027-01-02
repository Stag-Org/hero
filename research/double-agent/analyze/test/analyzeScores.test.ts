import Plugin from '../lib/Plugin';
import ProbeBucket from '../lib/ProbeBucket';
import * as Fs from 'fs';
import * as Os from 'os';
/* eslint-disable global-require */
import * as Path from 'path';
import Analyze from '../index';
import getAllPlugins from '../lib/getAllPlugins';
import ExpectedValueCheck from '../lib/checks/ExpectedValueCheck';
import BrowserDom from '../plugins/browser-dom-environment';
import { scoreAgainst } from './testPlugins';

// What jest.isolateModules did: fn requires modules afresh, and they are forgotten afterwards
function isolateModules(fn: () => void): void {
  const saved = { ...require.cache };
  for (const key of Object.keys(require.cache)) delete require.cache[key];
  try {
    fn();
  } finally {
    for (const key of Object.keys(require.cache)) delete require.cache[key];
    Object.assign(require.cache, saved);
  }
}

const userAgentId = 'mac-os-15--chrome-158-0';

test('a user agent with no data or no probes is incomplete, not 100 (#217)', () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'da-analyze-'));
  try {
    // probes for no plugin, and no collected data
    const probesDir = Path.join(dir, 'probes-data');
    Fs.mkdirSync(Path.join(probesDir, 'probes'), { recursive: true });
    Fs.mkdirSync(Path.join(probesDir, 'probe-buckets'));
    Fs.writeFileSync(Path.join(probesDir, 'layers.json'), '[]');
    for (const plugin of getAllPlugins()) {
      Fs.writeFileSync(Path.join(probesDir, 'probes', `${plugin.id}.json`), '[]');
      Fs.writeFileSync(Path.join(probesDir, 'probe-buckets', `${plugin.id}.json`), '[]');
    }
    Fs.mkdirSync(Path.join(dir, 'individual', userAgentId), { recursive: true });
    Fs.writeFileSync(Path.join(dir, 'individual', userAgentId, 'assignment.json'), '{}');

    const analyze = new Analyze(1, probesDir);
    expect(analyze.addIndividual(Path.join(dir, 'individual'), userAgentId)).toEqual([]);
    expect(analyze.incompleteByUserAgentId[userAgentId]).toContain('tcp');
    const scores = analyze.generateTestResults();
    expect(scores.individualByUserAgentId[userAgentId]).toBe(null);
    expect(scores.incompleteByUserAgentId[userAgentId]).toContain('browser-dom-environment');
    const raw = Path.join(dir, 'individual', userAgentId, 'raw-data');
    Fs.mkdirSync(raw);
    Fs.writeFileSync(Path.join(raw, 'fixture.json'), JSON.stringify({ userAgentId, data: {} }));
    analyze.plugins = [
      {
        id: 'fixture',
        hasProbesFor: () => true,
        isMeasured: () => true,
        runIndividual: () => Array(200000).fill({ humanScore: 95 }),
      } as any,
    ];
    expect(analyze.addIndividual(Path.join(dir, 'individual'), userAgentId)).toHaveLength(200000);
    if (process.platform !== 'win32') {
      const key = 'popular-00:' + userAgentId;
      Fs.mkdirSync(Path.join(dir, key));
      Fs.mkdirSync(Path.join(dir, 'popular-stale'));
      expect(analyze.addOverTime(dir, 'popular' as any)).toHaveLength(1);
      expect(
        analyze.generateTestResults().sessionsByPickType.popular[0].humanScore.overTime,
      ).toBeNull();
    }
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a new probe never takes an id a saved probe has (#218)', () => {
  const pluginId = 'probe-id-test';
  const checkA = new ExpectedValueCheck({ userAgentId }, { path: 'a' }, 1, 1);
  const checkB = new ExpectedValueCheck({ userAgentId }, { path: 'b' }, 1, 1);
  let firstId: string;
  let saved: Record<string, string>;
  isolateModules(() => {
    const IsolatedProbe = require('../lib/Probe').default;
    firstId = IsolatedProbe.create(checkA, pluginId).id;
    saved = { ...require('@double-agent/config').default.probeIdsMap[pluginId] };
  });
  // a later run: the saved ids are loaded and the counter starts over
  let secondId: string;
  isolateModules(() => {
    require('@double-agent/config').default.probeIdsMap[pluginId] = { ...saved };
    const IsolatedProbe = require('../lib/Probe').default;
    secondId = IsolatedProbe.create(checkB, pluginId).id;
  });
  expect(secondId).not.toBe(firstId);
});

test("what the profiler's automation removes is not flagged as automation (#219)", () => {
  const withHrefTranslate = {
    userAgentId,
    data: {
      https: {
        window: {
          _$type: 'object',
          HTMLAnchorElement: {
            _$type: 'class',
            prototype: {
              _$type: 'prototype',
              hrefTranslate: { _$type: 'getter', _$getterValue: '' },
            },
          },
        },
      },
    },
  };
  // a real Chrome has hrefTranslate (the profiler's automation removes it)
  expect(
    scoreAgainst(BrowserDom, 'browser-dom-environment', [withHrefTranslate], withHrefTranslate),
  ).toEqual([]);
});

test('a failed over-time check lowers the session total (#228)', () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'da-analyze-'));
  try {
    const probesDir = Path.join(dir, 'probes-data');
    Fs.mkdirSync(Path.join(probesDir, 'probes'), { recursive: true });
    Fs.mkdirSync(Path.join(probesDir, 'probe-buckets'));
    Fs.writeFileSync(Path.join(probesDir, 'layers.json'), '[]');
    for (const plugin of getAllPlugins()) {
      Fs.writeFileSync(Path.join(probesDir, 'probes', `${plugin.id}.json`), '[]');
      Fs.writeFileSync(Path.join(probesDir, 'probe-buckets', `${plugin.id}.json`), '[]');
    }
    const analyze = new Analyze(1, probesDir) as any;
    analyze.resultsMap.byUserAgentId[userAgentId] = [];
    analyze.resultsMap.byPickType.popular = [
      { userAgentId, flags: [{ humanScore: 0 }] },
      { userAgentId, flags: [] },
    ];
    const scores = analyze.generateTestResults();
    expect(scores.total.random).toBeNull();
    analyze.resultsMap.byPickType.random=[{userAgentId:'unassigned',flags:[]}];
    expect(JSON.parse(JSON.stringify(analyze.generateTestResults())).sessionsByPickType.random[0].humanScore.individual).toBeNull();
    analyze.addOverTime(Path.join(dir,'absent'),'random');
    expect(analyze.generateTestResults().sessionsByPickType.random).toEqual([]);
    expect(scores.sessionsByPickType.popular.map((x: any) => x.humanScore.total)).toEqual([0, 100]);
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('new layers restart bucket numbering and keep IDs unique per layer',()=>{
 const layer=()=>({id:'example',key:'zztest',pluginId:'example'} as any);
 const make=(l:any)=>ProbeBucket.create(l,[{} as any],[],class {} as any,class {} as any).id;
 const first=layer();
 const id=make(first);
 expect(make(first)).not.toBe(id);
 expect(make(layer())).toBe(id);
});

test('a missing value does not blame another matching member of the same check', () => {
  const plugin = Object.create(Plugin.prototype);
  plugin.layers = [{ key: 'example', id: 'one' }];
  plugin.probeBuckets = [{
    layerId: 'one', userAgentIds: [],
    probes: ['a','b','c'].map(signature => ({
      checkType: 'Individual',
      check: { signature, id: 'group', generateHumanScore: value => value ? 100 : 0 },
    })),
  }];
  for (const values of [['a','b'],['b','a'],['a']]) {
    const flags = plugin.runProbes('example','test',values.map(signature => ({ id:'group', signature })));
    expect(flags.at(-1)).toMatchObject({checkSignature:'c',invalidCheckSignature:'[None Provided]'});
  }
});
