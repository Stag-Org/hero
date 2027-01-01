import { BrowserUtils } from '@stag-org/unblocked-agent-testing/index';
import Browser from '../lib/Browser';
import { TestServer } from './server';

test.each(['sidebar', 'iframe', 'visible'])(
  'scroll the requested element into view (%s)',
  async kind => {
    const server = await TestServer.create(0);
    const browser = new Browser(BrowserUtils.defaultBrowserEngine);
    const button =
      '<button onclick="document.title=\'clicked\'" style="margin-left:250px;height:40px">Action</button>';
    const spacer = '<div style="height:3000px"></div>';
    const sidebar =
      '<div id="side" style="position:fixed;left:0;top:0;height:100vh;width:180px;overflow:auto;overscroll-behavior:contain">' +
      spacer +
      '</div>';
    server.setRoute('/parent', (_req, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end(
        '<body>' +
          sidebar +
          (kind === 'visible' ? '' : spacer) +
          (kind === 'iframe' ? '<iframe width="450" height="150" src="/child"></iframe>' : button) +
          '</body>',
      );
    });
    server.setRoute('/child', (_req, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end('<body>' + button + '</body>');
    });
    try {
      await browser.launch();
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(server.url('parent'), { timeoutMs: 4000 });
      await page.waitForLoad('AllContentLoaded', { timeoutMs: 5000 });
      await page.mouse.move(50, 50);
      const target =
        kind === 'iframe' ? page.frames.find(frame => frame.parentId)! : page.mainFrame;
      await target.click('button');
      expect(await target.evaluate('document.title')).toBe('clicked');
      expect(await page.evaluate('document.getElementById("side").scrollTop')).toBe(0);
      if (kind === 'visible') expect(await page.evaluate('scrollY')).toBe(0);
    } finally {
      await browser.close();
      await server.stop();
    }
  },
  18000,
);
