import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import BrowserEmulator from '../index';
import { getPrimaryLocale } from '../lib/helpers/setLocale';

let koaServer: ITestKoaServer;
let pool: Pool;

const logger = TestLogger.forTest(module);

beforeEach(Helpers.beforeEach);
beforeAll(async () => {
  pool = new Pool({ plugins: [BrowserEmulator] });
  Helpers.onClose(() => pool.close(), true);
  await pool.start();
  koaServer = await Helpers.runKoaServer();
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

describe('basic Locale and Timezone tests', () => {
  it('should be able to set a timezoneId', async () => {
    const agent = pool.createAgent({
      logger,
      options: {
        timezoneId: 'America/Los_Angeles',
      },
    });
    Helpers.needsClosing.push(agent);
    await new Promise((resolve) => setTimeout(resolve, 1e3));

    const page = await agent.newPage();
    await page.goto(`${koaServer.baseUrl}`);

    const formatted = 'Sat Nov 19 2016 10:12:34 GMT-0800 (Pacific Standard Time)';
    const timezoneOffset = await page.evaluate('new Date(1479579154987).toString()');
    expect(timezoneOffset).toBe(formatted);
  });

  it('should affect accept-language header', async () => {
    const agent = pool.createAgent({
      logger,
      options: { locale: 'en-GB,en' },
    });
    Helpers.needsClosing.push(agent);

    let acceptLanguage = '';
    koaServer.get('/headers', (ctx) => {
      acceptLanguage = ctx.get('accept-language');
      ctx.body = '<html></html>';
    });

    const page = await agent.newPage();
    await page.goto(`${koaServer.baseUrl}/headers`);
    expect(acceptLanguage).toBe('en-GB,en;q=0.9');
  });

  it('should affect navigator.language', async () => {
    const agent = pool.createAgent({
      logger,
      options: { locale: 'fr-CH,fr-CA' },
    });
    Helpers.needsClosing.push(agent);

    const page = await agent.newPage();
    await page.goto(`${koaServer.baseUrl}`);
    const result = await page.evaluate(`navigator.language`);
    expect(result).toBe('fr-CH');

    const result2 = await page.evaluate(`navigator.languages`);
    expect(result2).toStrictEqual(['fr-CH', 'fr-CA']);
  });

  it('should give Intl the same locale as navigator.language', async () => {
    for (const locale of [undefined, 'en-US,en', 'fr-CH,fr-CA', 'de-DE,de;q=0.9,en;q=0.8']) {
      const agent = pool.createAgent({ logger, options: { locale } });
      Helpers.needsClosing.push(agent);

      const page = await agent.newPage();
      await page.goto(`${koaServer.baseUrl}`);
      const result = await page.evaluate<{ [key: string]: string }>(`({
        language: navigator.language,
        dateTime: Intl.DateTimeFormat().resolvedOptions().locale,
        number: Intl.NumberFormat().resolvedOptions().locale,
      })`);
      // the default is the first language of the emulator data's list ("en-US,en")
      expect(result.language).toBe(locale?.split(',')[0] ?? 'en-US');
      expect(result.dateTime).toBe(result.language);
      expect(result.number).toBe(result.language);
      await agent.close();
    }
  });

  it('should format number', async () => {
    {
      const agent = pool.createAgent({
        logger,
        options: { locale: 'en-US,en;q=0.9' },
      });
      Helpers.needsClosing.push(agent);

      const page = await agent.newPage();
      await page.goto(`${koaServer.baseUrl}`);
      const result = await page.evaluate(`(1000000.5).toLocaleString()`);
      expect(result).toBe('1,000,000.5');
    }
    {
      const agent = pool.createAgent({
        logger,
        options: { locale: 'fr-CH' },
      });
      Helpers.needsClosing.push(agent);

      const page = await agent.newPage();
      await page.goto(`${koaServer.baseUrl}`);

      const result = await page.evaluate(`(1000000.5).toLocaleString()`);
      expect(result).toBe('1 000 000,5');
    }
  });

  it('should format date', async () => {
    {
      const agent = pool.createAgent({
        options: {
          locale: 'en-US',
          timezoneId: 'America/Los_Angeles',
        },
      });
      Helpers.needsClosing.push(agent);

      const page = await agent.newPage();
      await page.goto(`${koaServer.baseUrl}`);

      const formatted = 'Sat Nov 19 2016 10:12:34 GMT-0800 (Pacific Standard Time)';

      const result = await page.evaluate(`new Date(1479579154987).toString()`);
      expect(result).toBe(formatted);
    }
    {
      const agent = pool.createAgent({
        logger,
        options: {
          locale: 'de-DE',
          timezoneId: 'Europe/Berlin',
        },
      });
      Helpers.needsClosing.push(agent);

      const page = await agent.newPage();
      await page.goto(`${koaServer.baseUrl}`);

      const formatted = 'Sat Nov 19 2016 19:12:34 GMT+0100 (Mitteleuropäische Normalzeit)';
      const result = await page.evaluate(`new Date(1479579154987).toString()`);
      expect(result).toBe(formatted);
    }
  });
});

describe('getPrimaryLocale', () => {
  it('returns the first language of a list without its weight', () => {
    expect(getPrimaryLocale('en-US,en')).toBe('en-US');
    expect(getPrimaryLocale('en-US,en;q=0.9')).toBe('en-US');
    expect(getPrimaryLocale('fr-CH')).toBe('fr-CH');
    expect(getPrimaryLocale(' de-DE ;q=1.0, en')).toBe('de-DE');
  });

  it('returns nothing when there is no usable language', () => {
    expect(getPrimaryLocale('')).toBeUndefined();
    expect(getPrimaryLocale(undefined)).toBeUndefined();
    expect(getPrimaryLocale('*')).toBeUndefined();
  });
});

describe('geolocation', () => {
  it('should be able to set a geolocation', async () => {
    const agent = pool.createAgent({
      logger,
      options: { geolocation: { longitude: 10, latitude: 10 } },
    });
    Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    await page.goto(koaServer.baseUrl);

    const geolocation =
      await page.evaluate(`new Promise(resolve => navigator.geolocation.getCurrentPosition(position => {
        resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      }))`);
    expect(geolocation).toEqual({
      latitude: 10,
      longitude: 10,
    });
  });
});
