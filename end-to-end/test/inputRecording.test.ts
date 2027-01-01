/**
 * Records what a page receives when Hero does the recorder page's tasks (issue #53), for comparison with recordings
 * of people (plugins/default-human-emulator/recorder/README.md).
 *
 * Opt-in: set HERO_INPUT_RECORDING_DIR to the folder to write the recordings to. One recording per emulated operating
 * system, named hero-<os>.json.
 */
import * as Fs from 'fs';
import * as Path from 'path';
import { Helpers, Hero } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';
import type { IInputRecording } from '@stag-org/default-human-emulator/recorder/analyze';

// describeIfRecording runs these tests only when the folder is set
const outDir = process.env.HERO_INPUT_RECORDING_DIR!;
const describeIfRecording = outDir ? describe : describe.skip;
const recorderHtml = require.resolve('@stag-org/default-human-emulator/recorder/recorder.html');
const sentence = 'The quick brown fox jumps over the lazy dog.';

let koaServer: ITestKoaServer;

describeIfRecording('Input recording (#53)', () => {
  beforeAll(async () => {
    koaServer = await Helpers.runKoaServer();
    koaServer.get('/recorder', ctx => {
      ctx.type = 'text/html';
      ctx.body = Fs.readFileSync(recorderHtml, 'utf8');
    });
    Fs.mkdirSync(outDir, { recursive: true });
  });
  afterAll(Helpers.afterAll);
  afterEach(Helpers.afterEach);

  test.each([
    ['windows', '~ windows = 11'],
    ['mac', '~ mac'],
  ])(
    'records Hero on %s',
    async (os, userAgent) => {
      const hero = new Hero({ userAgent });
      Helpers.needsClosing.push(hero);
      await hero.goto(`${koaServer.baseUrl}/recorder`);
      await hero.waitForPaintingStable();

      for (let i = 0; i < 8; i += 1) {
        await hero.click(hero.document.querySelector(`#target-${i}`));
      }
      await hero.interact({ doubleclick: hero.document.querySelector('#dbl') });
      await hero.click(hero.document.querySelector('#text'));
      await hero.type(sentence);
      await hero.click(hero.document.querySelector('#scroll-target'));

      const recording: IInputRecording = await hero.getJsValue('window.inputRecording()', {
        world: 'main',
      });
      recording.source = 'hero';
      expect(recording.complete).toBe(true);
      const temp = Fs.mkdtempSync(Path.join(outDir, '.recording-'));
      try {
        const path = Path.join(temp, 'data.json');
        Fs.writeFileSync(path, JSON.stringify(recording));
        Fs.renameSync(path, Path.join(outDir, `hero-${os}.json`));
      } finally {
        Fs.rmSync(temp, { recursive: true, force: true });
      }
    },
    120e3,
  );
});
