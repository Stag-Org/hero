"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const hero_testing_1 = require("@stag-org/hero-testing");
let koaServer;
beforeAll(async () => {
    koaServer = await hero_testing_1.Helpers.runKoaServer();
    koaServer.get('/request-page', ctx => {
        ctx.cookies.set('visited', 'yes');
        ctx.body = '<html><body>page</body></html>';
    });
    koaServer.get('/request-api', ctx => {
        ctx.body = { cookie: ctx.get('cookie'), mode: ctx.get('sec-fetch-mode') };
    });
});
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
describe('hero.request', () => {
    it('shares cookies with the page loaded in the browser', async () => {
        const hero = new hero_testing_1.Hero();
        hero_testing_1.Helpers.needsClosing.push(hero);
        await hero.goto(`${koaServer.baseUrl}/request-page`);
        const response = await hero.request(`${koaServer.baseUrl}/request-api`, {
            mode: 'fetch',
            referrer: `${koaServer.baseUrl}/request-page`,
        });
        expect(response.ok).toBe(true);
        expect(response.header('Content-Type')).toContain('application/json');
        expect(response.json()).toEqual({ cookie: 'visited=yes', mode: 'cors' });
    });
    it('works in a browserless session', async () => {
        const hero = new hero_testing_1.Hero({ mode: 'browserless' });
        hero_testing_1.Helpers.needsClosing.push(hero);
        const page = await hero.request(`${koaServer.baseUrl}/request-page`);
        expect(page.status).toBe(200);
        expect(page.text()).toContain('page');
        const api = await hero.request(`${koaServer.baseUrl}/request-api`);
        expect(api.json()).toEqual({ cookie: 'visited=yes', mode: 'navigate' });
        await hero.close();
    });
});
//# sourceMappingURL=request.test.js.map