import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import Analyze from '../index';
import getAllPlugins from '../lib/getAllPlugins';
import BrowserCodecs from '../plugins/browser-codecs';
import BrowserDom from '../plugins/browser-dom-environment';
import BrowserFingerprints from '../plugins/browser-fingerprints';
import BrowserFonts from '../plugins/browser-fonts';
import BrowserSpeech from '../plugins/browser-speech';
import { clone, scoreAgainst } from './testPlugins';

const userAgentId = 'mac-os-15--chrome-158-0';
const otherUserAgentId = 'mac-os-14--chrome-158-0';
let dir: string;

beforeEach(() => {
  dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'da-partial-'));
});

afterEach(() => {
  Fs.rmSync(dir, { recursive: true, force: true });
});

// An Analyze with the probes of one plugin, saved and loaded as JSON
function analyzeWith(
  PluginClass: new (dir: string) => any,
  pluginId: string,
  references: any[],
): Analyze {
  const probesDir = Path.join(dir, 'probes-data');
  Fs.mkdirSync(Path.join(probesDir, 'probes'), { recursive: true });
  Fs.mkdirSync(Path.join(probesDir, 'probe-buckets'));
  const plugin = new PluginClass(Path.resolve(__dirname, '../plugins', pluginId));
  plugin.initialize(references.map(clone));
  Fs.writeFileSync(Path.join(probesDir, 'layers.json'), JSON.stringify(plugin.layers));
  for (const { id } of getAllPlugins()) {
    const isTested = id === pluginId;
    const write = (folder: string, data: any[]): void =>
      Fs.writeFileSync(Path.join(probesDir, folder, `${id}.json`), JSON.stringify(data));
    write('probes', isTested ? plugin.probes : []);
    write('probe-buckets', isTested ? plugin.probeBuckets : []);
  }
  return new Analyze(1, probesDir);
}

function saveProfile(sessionDir: string, fileName: string, profile: any): void {
  const rawDir = Path.join(dir, sessionDir, 'raw-data');
  Fs.mkdirSync(rawDir, { recursive: true });
  Fs.writeFileSync(Path.join(rawDir, `${fileName}.json`), JSON.stringify(profile));
}

const dom = (extras: any = {}): any => ({
  window: {
    _$type: 'object',
    language: { _$type: 'string', _$value: 'en-US', _$flags: 'ce' },
    ...extras,
  },
});

test('a DOM profile without the https window is incomplete, and no reference', () => {
  const reference = { userAgentId, data: { https: dom() } };
  const partial = { userAgentId, data: { http: dom() } };
  const analyze = analyzeWith(BrowserDom, 'browser-dom-environment', [partial, reference]);

  saveProfile(`individual/${userAgentId}`, 'browser-dom-environment--http', {
    userAgentId,
    data: dom(),
  });
  expect(analyze.addIndividual(Path.join(dir, 'individual'), userAgentId)).toEqual([]);
  expect(analyze.incompleteByUserAgentId[userAgentId]).toContain('browser-dom-environment');

  saveProfile(`individual/${userAgentId}`, 'browser-dom-environment--https', {
    userAgentId,
    data: dom({ language: { _$type: 'string', _$value: 'de-DE', _$flags: 'ce' } }),
  });
  // the partial reference doesn't make the complete one's probes optional
  const flags = analyze.addIndividual(Path.join(dir, 'individual'), userAgentId);
  expect(flags.map(x => x.checkId)).toEqual(['window.language:StringCheck']);
  expect(analyze.incompleteByUserAgentId[userAgentId]).not.toContain('browser-dom-environment');
});

test('speech data without the https page is incomplete, not an empty voice list', () => {
  const noVoices = { userAgentId, data: { https: { voices: [] as any[] } } };
  const analyze = analyzeWith(BrowserSpeech, 'browser-speech', [noVoices]);
  saveProfile(`individual/${userAgentId}`, 'browser-speech', {
    userAgentId,
    data: { http: { voices: [] } },
  });
  expect(analyze.addIndividual(Path.join(dir, 'individual'), userAgentId)).toEqual([]);
  expect(analyze.incompleteByUserAgentId[userAgentId]).toContain('browser-speech');

  // as a reference, it expects nothing either
  const voice = { name: 'Samantha', lang: 'en-US', localService: true, default: true };
  const withVoice = { userAgentId, data: { https: { voices: [voice] } } };
  const httpOnly = { userAgentId, data: { http: { voices: [] as any[] } } };
  const flags = scoreAgainst(BrowserSpeech, 'browser-speech', [httpOnly, withVoice], noVoices);
  expect(flags.map(x => x.checkId).sort()).toEqual([
    'voice:Samantha:StringCheck',
    'voices.any:BooleanCheck',
  ]);
});

test('a user agent with only over-time probes is incomplete', () => {
  const fingerprints = (id: string): any => ({
    userAgentId: id,
    data: [
      { browserHash: 'a', components: [] },
      { browserHash: 'a', components: [] },
    ],
  });
  const analyze = analyzeWith(BrowserFingerprints, 'browser-fingerprints', [
    fingerprints(otherUserAgentId),
  ]);
  const plugin = analyze.plugins.find(x => x.id === 'browser-fingerprints');
  expect(plugin.hasProbesFor(otherUserAgentId)).toBe(true);
  saveProfile(`individual/${userAgentId}`, 'browser-fingerprints', fingerprints(userAgentId));
  analyze.addIndividual(Path.join(dir, 'individual'), userAgentId);
  expect(analyze.incompleteByUserAgentId[userAgentId]).toContain('browser-fingerprints');
});

test('a reference that found no fonts makes the fonts of the others optional', () => {
  const fonts = (...names: string[]): any => ({ userAgentId, data: { fonts: names } });
  const score = (references: any[], tested: any): string[] =>
    scoreAgainst(BrowserFonts, 'browser-fonts', references, tested).map(x => x.checkId);
  expect(score([fonts(), fonts('Arial')], fonts())).toEqual([]);
  expect(score([fonts(), fonts('Arial')], fonts('Arial'))).toEqual([]);
  expect(score([fonts('Arial'), fonts('Arial')], fonts())).toEqual(['font:Arial:BooleanCheck']);
});

function codecs(probablyPlays: string[], media: any = {}): any {
  const none = { recordingFormats: [] as any[], probablyPlays: [] as any[], maybePlays: [] as any[] };
  return {
    userAgentId,
    data: {
      audioSupport: { ...none, probablyPlays },
      videoSupport: none,
      webRtcAudioCodecs: [],
      webRtcVideoCodecs: [],
      ...media,
    },
  };
}

test('codecs must include all those of one reference', () => {
  const references = [codecs(['aac', 'opus']), codecs(['aac', 'flac'])];
  const score = (...names: string[]): string[] =>
    scoreAgainst(BrowserCodecs, 'browser-codecs', references, codecs(names)).map(x => x.checkId);
  expect(score('aac', 'opus')).toEqual([]);
  expect(score('aac', 'flac')).toEqual([]);
  expect(score('aac')).toEqual(['audioSupport.probablyPlays:StringArrayCheck']);

  // a reference with no more than what every reference has
  references.push(codecs(['aac']));
  expect(score('aac')).toEqual([]);
});

test('probes saved before optionalReferences accept any match', () => {
  const analyze = analyzeWith(BrowserCodecs, 'browser-codecs', [
    codecs(['aac', 'opus']),
    codecs(['aac', 'flac']),
  ]);
  const plugin = analyze.plugins.find(x => x.id === 'browser-codecs');
  for (const bucket of plugin.probeBuckets as any[]) delete bucket.optionalReferences;
  expect(plugin.runIndividual(codecs(['aac']))).toEqual([]);
});

test('a media query that timed out in the reference expects nothing', () => {
  const answered = codecs(['aac'], { keySystems: { widevine: 'supported' } });
  const score = (...references: any[]): string[] =>
    scoreAgainst(BrowserCodecs, 'browser-codecs', references, answered).map(x => x.checkId);
  expect(score(codecs(['aac'], { keySystems: 'timeout' }))).toEqual([]);
  expect(score(codecs(['aac'], { keySystems: { widevine: 'timeout' } }))).toEqual([]);
  expect(score(codecs(['aac'], { keySystems: { widevine: 'none' } }))).toEqual([
    'keySystems.widevine:StringCheck',
  ]);
});

test('each reference decides how many fingerprint samples its user agent needs', () => {
  const fingerprints = (id: string, count: number): any => ({
    userAgentId: id,
    data: Array.from({ length: count }, () => ({ browserHash: 'a', components: [] as any[] })),
  });
  const references = [fingerprints(otherUserAgentId, 1), fingerprints(userAgentId, 2)];
  const score = (id: string, count: number): number =>
    scoreAgainst(
      BrowserFingerprints,
      'browser-fingerprints',
      references,
      fingerprints(id, count),
    ).length;
  expect(score(userAgentId, 2)).toBe(0);
  expect(score(userAgentId, 1)).toBe(1);
  expect(score(otherUserAgentId, 1)).toBe(0);
  expect(score(otherUserAgentId, 2)).toBe(0);
});

test.skipIf(process.platform === 'win32').each([
  ['one session', ['a'], [100]],
  ['three distinct sessions', ['a', 'b', 'c'], [100, 100, 100]],
  ['eight identical sessions', Array(8).fill('a'), Array(8).fill(0)],
  ['a pair in eight', ['a', 'b', 'a', 'c', 'd', 'e', 'f', 'g'], Array(8).fill(100)],
])('over-time uniqueness of %s', (_, hashes, expected) => {
  const profile = (browserHash: string): any => ({
    userAgentId,
    data: [{ browserHash, components: [] }],
  });
  const analyze = analyzeWith(BrowserFingerprints, 'browser-fingerprints', [profile('z')]);
  hashes.forEach((hash, i) =>
    saveProfile(`overtime/popular-0${i}:${userAgentId}`, 'browser-fingerprints', profile(hash)),
  );
  const results = analyze.addOverTime(Path.join(dir, 'overtime'), 'popular' as any);
  expect(results.map(x => Math.min(100, ...x.flags.map(flag => flag.humanScore)))).toEqual(
    expected,
  );
});
