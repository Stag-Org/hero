import BrowserFonts from '@double-agent/analyze/plugins/browser-fonts';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import Config from '../index';
import ProbesGenerator from '../lib/ProbesGenerator';

const userAgentIds = ['mac-os-14--chrome-158-0', 'mac-os-15--chrome-158-0'];

test('what every profiled browser has is one bucket', () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'da-buckets-'));
  const saved = Config.userAgentIds;
  try {
    // two machines profiled the second one
    for (const name of [...userAgentIds, `${userAgentIds[1]}@studio`]) {
      Fs.mkdirSync(Path.join(dir, name));
    }
    // eslint-disable-next-line no-new
    new ProbesGenerator(dir);
    expect([...Config.userAgentIds].sort()).toEqual(userAgentIds);

    const plugin = new BrowserFonts(
      Path.resolve(__dirname, '../../analyze/plugins/browser-fonts'),
    );
    plugin.initialize([
      { userAgentId: userAgentIds[0], data: { fonts: ['Arial'] } },
      { userAgentId: userAgentIds[1], data: { fonts: ['Arial', 'Helvetica'] } },
    ] as any);
    expect(plugin.probeBuckets.map(x => [x.userAgentIds, x.probes.length])).toEqual([
      [userAgentIds, 1],
      [[userAgentIds[1]], 1],
    ]);
  } finally {
    Config.userAgentIds = saved;
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});
