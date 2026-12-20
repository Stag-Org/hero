"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const hero_testing_1 = require("@stag-org/hero-testing");
const IInteractions_1 = require("@stag-org/unblocked-specification/agent/interact/IInteractions");
const utils_1 = require("@stag-org/commons/lib/utils");
const Location_1 = require("@stag-org/unblocked-specification/agent/browser/Location");
const MitmRequestAgent_1 = require("@stag-org/unblocked-agent-mitm/lib/MitmRequestAgent");
const Session_1 = require("../lib/Session");
const index_1 = require("../index");
const InjectedScripts_1 = require("../lib/InjectedScripts");
let koaServer;
let connection;
beforeAll(async () => {
    const core = new index_1.default();
    connection = core.addConnection();
    await connection.connect();
    hero_testing_1.Helpers.onClose(() => connection.disconnect(), true);
    koaServer = await hero_testing_1.Helpers.runKoaServer();
});
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
describe('UserProfile cookie tests', () => {
    it('should be able to save and restore cookies', async () => {
        const meta = await connection.createSession();
        const tab = Session_1.default.getTab(meta);
        hero_testing_1.Helpers.needsClosing.push(tab.session);
        koaServer.get('/cookie', ctx => {
            ctx.cookies.set('cookietest', 'Is Set');
            ctx.body = `<body><h1>cookie page</h1></body>`;
        });
        let cookie = 'not set';
        koaServer.get('/cookie2', ctx => {
            cookie = ctx.cookies.get('cookietest');
            ctx.body = `<body><h1>cookie page 2</h1></body>`;
        });
        await tab.goto(`${koaServer.baseUrl}/cookie`);
        await tab.waitForLoad('PaintingStable');
        const profile = await tab.session.exportUserProfile();
        expect(profile.cookies).toHaveLength(1);
        expect(profile.cookies[0].name).toBe('cookietest');
        expect(profile.cookies[0].value).toBe('Is Set');
        // try loading an empty session now to confirm cookies are gone without reloading
        const meta2 = await connection.createSession();
        const tab2 = Session_1.default.getTab(meta2);
        hero_testing_1.Helpers.needsClosing.push(tab2.session);
        const core2Cookies = await tab2.session.exportUserProfile();
        expect(core2Cookies.cookies).toHaveLength(0);
        await tab2.goto(`${koaServer.baseUrl}/cookie2`);
        await tab2.waitForLoad('PaintingStable');
        expect(cookie).not.toBeTruthy();
        expect(profile.userAgentString).toBeTruthy();
        const meta3 = await connection.createSession({
            userProfile: profile,
        });
        const tab3 = Session_1.default.getTab(meta3);
        hero_testing_1.Helpers.needsClosing.push(tab3.session);
        const cookiesBefore = await tab3.session.exportUserProfile();
        expect(cookiesBefore.cookies).toHaveLength(1);
        expect(cookiesBefore.userAgentString).toBe(profile.userAgentString);
        expect((await tab3.session.getHeroMeta()).userAgentString).toBe(profile.userAgentString);
        expect(cookiesBefore.deviceProfile).toEqual(profile.deviceProfile);
        await tab3.goto(`${koaServer.baseUrl}/cookie2`);
        await tab3.waitForLoad('PaintingStable');
        expect(cookie).toBe('Is Set');
    }, 20e3);
    it('should track cookies from other domains', async () => {
        let profile;
        {
            const meta = await connection.createSession();
            const tab = Session_1.default.getTab(meta);
            const session = tab.session;
            hero_testing_1.Helpers.needsClosing.push(session);
            session.mitmRequestSession.interceptorHandlers.push({
                urls: ['https://ulixee.org/*'],
                types: [],
                handlerFn(url, type, request, response) {
                    response.setHeader('Set-Cookie', [
                        'cross1=1; SameSite=None; Secure; HttpOnly',
                        'cross2=2; SameSite=None; Secure; HttpOnly',
                    ]);
                    response.end(`<html><p>frame body</p></html>`);
                    return true;
                },
            });
            koaServer.get('/cross-cookie', ctx => {
                ctx.cookies.set('cookietest', 'mainsite');
                ctx.body = `<body><h1>cross cookies page</h1><iframe src="https://ulixee.org/cookie"/></body>`;
            });
            await tab.goto(`${koaServer.baseUrl}/cross-cookie`);
            await tab.waitForLoad('PaintingStable');
            await tab.page.frames[1].waitForLifecycleEvent('load');
            profile = await tab.session.exportUserProfile();
            expect(profile.cookies).toHaveLength(3);
            expect(profile.cookies[0].name).toBe('cookietest');
            expect(profile.cookies[0].value).toBe('mainsite');
            expect(profile.cookies[1].name).toBe('cross1');
            expect(profile.cookies[1].value).toBe('1');
            await session.close();
        }
        {
            const meta = await connection.createSession({
                userProfile: profile,
            });
            const tab = Session_1.default.getTab(meta);
            const session = tab.session;
            hero_testing_1.Helpers.needsClosing.push(session);
            const dlfCookies = (0, utils_1.createPromise)();
            const sameCookies = (0, utils_1.createPromise)();
            session.mitmRequestSession.interceptorHandlers.push({
                urls: ['https://ulixee.org/*'],
                types: [],
                handlerFn(url, type, request, response) {
                    dlfCookies.resolve(request.headers.cookie);
                    response.end(`<html><p>frame body</p></html>`);
                    return true;
                },
            });
            koaServer.get('/cross-cookie2', ctx => {
                sameCookies.resolve(ctx.cookies.get('cookietest'));
                ctx.body = `<body><h1>cross cookies page</h1><iframe src="https://ulixee.org/cookie2"/></body>`;
            });
            await tab.goto(`${koaServer.baseUrl}/cross-cookie2`);
            await tab.waitForLoad('PaintingStable');
            await expect(dlfCookies).resolves.toBe('cross1=1; cross2=2');
            await expect(sameCookies).resolves.toBe('mainsite');
            await session.close();
        }
    });
});
describe('UserProfile Dom storage tests', () => {
    it('should be able to save and restore local/session storage', async () => {
        const meta = await connection.createSession();
        const tab = Session_1.default.getTab(meta);
        hero_testing_1.Helpers.needsClosing.push(tab.session);
        koaServer.get('/local', ctx => {
            ctx.body = `<body>
<h1>storage page</h1>
<script>
localStorage.setItem('Test1', 'value1');
localStorage.setItem('Test2', 'value2');
localStorage.setItem('Test3', 'value3');
localStorage.removeItem('Test2');

sessionStorage.setItem('STest1', 'value1');
sessionStorage.setItem('STest2', 'value2');
sessionStorage.setItem('STest3', 'value3');
sessionStorage.removeItem('STest3');
</script>
</body>`;
        });
        koaServer.get('/localrestore', ctx => {
            ctx.body = `<body>
<div id="local"></div>
<div id="session"></div>
<script>
const local1 = localStorage.getItem('Test1');
const local2 = localStorage.getItem('Test2');
const local3 = localStorage.getItem('Test3');
document.querySelector('#local').innerHTML = [local1,local2,local3].join(',');

const session1 = sessionStorage.getItem('STest1');
const session2 = sessionStorage.getItem('STest2');
const session3 = sessionStorage.getItem('STest3');
document.querySelector('#session').innerHTML = [session1,session2,session3].join(',');
</script>
</body>`;
        });
        await tab.goto(`${koaServer.baseUrl}/local`);
        await tab.waitForLoad('PaintingStable');
        const profile = await tab.session.exportUserProfile();
        expect(profile.cookies).toHaveLength(0);
        expect(profile.storage[koaServer.baseUrl]?.localStorage).toHaveLength(2);
        expect(profile.storage[koaServer.baseUrl]?.sessionStorage).toHaveLength(2);
        const meta2 = await connection.createSession({
            userProfile: profile,
        });
        const tab2 = Session_1.default.getTab(meta2);
        hero_testing_1.Helpers.needsClosing.push(tab2.session);
        await tab2.goto(`${koaServer.baseUrl}/localrestore`);
        await tab2.waitForLoad('PaintingStable');
        const localContent = await tab2.execJsPath([
            'document',
            ['querySelector', '#local'],
            'textContent',
        ]);
        expect(localContent.value).toBe('value1,,value3');
        const sessionContent = await tab2.execJsPath([
            'document',
            ['querySelector', '#session'],
            'textContent',
        ]);
        expect(sessionContent.value).toBe('value1,value2,');
        await tab.close();
        await tab2.close();
    });
    it('should be able to restore storage for a large number of sites', async () => {
        const storage = {
            [`http://${koaServer.baseHost}`]: {
                indexedDB: [],
                localStorage: [['test', '1']],
                sessionStorage: [['test', '2']],
            },
        };
        for (let i = 0; i < 100; i += 1) {
            // reserved .test names (RFC 2606): the proxy can't reach a real site while it installs the profile (#119)
            storage[`https://${i === 1 ? 'D' : 'd'}omain${i}.test`] = {
                indexedDB: [],
                localStorage: [
                    ['1', '2'],
                    ['test2', '1'],
                ],
                sessionStorage: [
                    ['1', '2'],
                    ['test2', '1'],
                ],
            };
        }
        const meta = await connection.createSession({
            userProfile: {
                storage,
            },
        });
        const tab = Session_1.default.getTab(meta);
        hero_testing_1.Helpers.needsClosing.push(tab.session);
        await tab.goto(`${koaServer.baseUrl}`);
        await tab.waitForLoad('PaintingStable');
        await expect(tab.getJsValue('localStorage.getItem("test")')).resolves.toBe('1');
        await expect(tab.getJsValue('sessionStorage.getItem("test")')).resolves.toBe('2');
    }, 30e3);
    it('restores stored values that contain </script> (#214)', async () => {
        const tricky = '<b>"quoted"</b></script><script>window.broken = true</script>\u2028done';
        const storage = {
            [koaServer.baseUrl]: {
                indexedDB: [],
                localStorage: [
                    ['html', tricky],
                    ['plain', '1'],
                ],
                sessionStorage: [['html', tricky]],
            },
        };
        const meta = await connection.createSession({ userProfile: { storage } });
        const tab = Session_1.default.getTab(meta);
        hero_testing_1.Helpers.needsClosing.push(tab.session);
        await tab.goto(`${koaServer.baseUrl}`);
        await tab.waitForLoad('PaintingStable');
        await expect(tab.getJsValue('localStorage.getItem("html")')).resolves.toBe(tricky);
        await expect(tab.getJsValue('localStorage.getItem("plain")')).resolves.toBe('1');
        await expect(tab.getJsValue('sessionStorage.getItem("html")')).resolves.toBe(tricky);
    });
    it('fails session creation when IndexedDB cannot be restored (#215)', async () => {
        const restoreScript = jest
            .spyOn(InjectedScripts_1.default, 'getIndexedDbStorageRestoreScript')
            .mockReturnValue(`async function restoreUserStorage() { throw new Error('forced restore error'); }`);
        const sessionId = 'failed-indexeddb-restore';
        try {
            const created = connection.createSession({
                sessionId,
                userProfile: {
                    storage: {
                        [koaServer.baseUrl]: {
                            indexedDB: [{ name: 'db1', version: 1, objectStores: [], data: {} }],
                            localStorage: [],
                            sessionStorage: [],
                        },
                    },
                },
            });
            const outcome = await Promise.race([
                created.then(() => 'created', (error) => error.message),
                new Promise(resolve => setTimeout(() => resolve('hung'), 20e3).unref()),
            ]);
            expect(outcome).toContain('forced restore error');
            expect(Session_1.default.get(sessionId)).toBeUndefined();
        }
        finally {
            restoreScript.mockRestore();
        }
    }, 30e3);
    it('should be able to restore storage with the man-in-the-middle disabled', async () => {
        const storage = {
            [`http://${koaServer.baseHost}`]: {
                indexedDB: [],
                localStorage: [['test', '1']],
                sessionStorage: [['test', '2']],
            },
            [`https://domain.test`]: {
                indexedDB: [],
                localStorage: [
                    ['1', '2'],
                    ['test2', '1'],
                ],
                sessionStorage: [
                    ['1', '2'],
                    ['test2', '1'],
                ],
            },
        };
        const meta = await connection.createSession({
            disableMitm: true,
            userProfile: {
                storage,
            },
        });
        const tab = Session_1.default.getTab(meta);
        hero_testing_1.Helpers.needsClosing.push(tab.session);
        await tab.goto(`${koaServer.baseUrl}`);
        await tab.waitForLoad('PaintingStable');
        await expect(tab.getJsValue('localStorage.getItem("test")')).resolves.toBe('1');
        await expect(tab.getJsValue('sessionStorage.getItem("test")')).resolves.toBe('2');
    }, 30e3);
    it("should keep profile information for sites that aren't loaded in a session", async () => {
        const meta = await connection.createSession({
            userProfile: {
                cookies: [],
                storage: {
                    [koaServer.baseUrl]: {
                        indexedDB: [],
                        localStorage: [
                            ['Test1', 'value0'],
                            ['test2', 'value1'],
                        ],
                        sessionStorage: [],
                    },
                    // reserved .test names (RFC 2606): the proxy can't reach a real site while it installs the profile
                    'https://previousSite.test': {
                        indexedDB: [],
                        localStorage: [['test', 'site1.test']],
                        sessionStorage: [],
                    },
                    'https://site2.test': {
                        indexedDB: [],
                        localStorage: [['test2', 'site2.test']],
                        sessionStorage: [],
                    },
                },
            },
        });
        const tab = Session_1.default.getTab(meta);
        hero_testing_1.Helpers.needsClosing.push(tab.session);
        koaServer.get('/unloaded', ctx => {
            ctx.body = `<body>
<h1>storage page</h1>
<script>
localStorage.setItem('Test1', 'value1');
</script>
</body>`;
        });
        await tab.goto(`${koaServer.baseUrl}/unloaded`);
        await tab.waitForLoad('PaintingStable');
        const profile = await tab.session.exportUserProfile();
        expect(profile.cookies).toHaveLength(0);
        expect(profile.storage[koaServer.baseUrl]?.localStorage).toHaveLength(2);
        expect(profile.storage[koaServer.baseUrl]?.localStorage.find(x => x[0] === 'Test1')).toEqual([
            'Test1',
            'value1',
        ]);
        expect(profile.storage['https://previousSite.test'].localStorage).toEqual([
            ['test', 'site1.test'],
        ]);
        expect(profile.storage['https://site2.test'].localStorage).toEqual([['test2', 'site2.test']]);
        await tab.close();
    });
    it('should not make requests to end sites during profile "install"', async () => {
        const mitmSpy = jest.spyOn(MitmRequestAgent_1.default.prototype, 'request');
        await connection.createSession({
            userProfile: {
                cookies: [],
                storage: {
                    // reserved .test names (RFC 2606), so no real site is reachable either way
                    'https://site1.test': {
                        indexedDB: [],
                        localStorage: [['test', 'site1.test']],
                        sessionStorage: [],
                    },
                    'https://SITE2.test': {
                        indexedDB: [],
                        localStorage: [['test2', 'site2.test']],
                        sessionStorage: [],
                    },
                },
            },
        });
        const urls = mitmSpy.mock.calls.map(([ctx]) => ctx.url.href);
        mitmSpy.mockRestore();
        // the profile's sites must not be contacted. Other requests (one showed up on Windows with
        // Chrome 158, URL not yet known) are printed so they can be traced
        if (urls.length)
            console.log('Requests during profile install: %s', urls.join(', '));
        expect(urls.filter(url => /site1\.test|site2\.test/i.test(url))).toEqual([]);
    });
    it('should not connect to a stored site during profile "install", then use HTTP/2 there', async () => {
        const server = await hero_testing_1.Helpers.runHttp2Server((req, res) => {
            res.setHeader('content-type', 'text/html');
            res.end('<html><body><h1>Stored site</h1></body></html>');
        });
        let connections = 0;
        server.on('connection', () => (connections += 1));
        const meta = await connection.createSession({
            userProfile: {
                cookies: [],
                storage: {
                    [server.baseUrl]: {
                        indexedDB: [],
                        localStorage: [['installed', 'yes']],
                        sessionStorage: [],
                    },
                },
            },
        });
        const tab = Session_1.default.getTab(meta);
        hero_testing_1.Helpers.needsClosing.push(tab.session);
        // Chrome preconnects to each stored origin while the profile is installed (#127)
        expect(connections).toBe(0);
        await tab.goto(`${server.baseUrl}/visit`);
        await tab.waitForLoad('DomContentLoaded');
        expect(connections).toBeGreaterThan(0);
        const protocol = await tab.getJsValue(`performance.getEntriesByType('navigation')[0].nextHopProtocol`, { world: 'main' });
        expect(protocol).toBe('h2');
        expect(await tab.getJsValue(`localStorage.getItem('installed')`, { world: 'main' })).toBe('yes');
    });
    it('should not override changed variables on a second page load in a domain', async () => {
        const meta = await connection.createSession({
            userProfile: {
                storage: {
                    [koaServer.baseUrl]: {
                        indexedDB: [],
                        localStorage: [['test', 'beforeChange']],
                        sessionStorage: [],
                    },
                },
                cookies: [],
            },
        });
        const tab = Session_1.default.getTab(meta);
        hero_testing_1.Helpers.needsClosing.push(tab.session);
        koaServer.get('/local-change-pre', ctx => {
            ctx.body = `<body>
<h1>storage page</h1>
<a href="/local-change-post">Click</a>
<script>
  localStorage.setItem('test', 'changed');
</script>
</body>`;
        });
        koaServer.get('/local-change-post', ctx => {
            ctx.body = `<body>
<div id="local"></div>
<script>
document.querySelector('#local').innerHTML = localStorage.getItem('test');
</script>
</body>`;
        });
        await tab.goto(`${koaServer.baseUrl}/local-change-pre`);
        await tab.waitForLoad('PaintingStable');
        const profile = await tab.session.exportUserProfile();
        expect(profile.storage[koaServer.baseUrl]?.localStorage).toHaveLength(1);
        expect(profile.storage[koaServer.baseUrl]?.localStorage[0][1]).toBe('changed');
        await tab.interact([
            {
                command: IInteractions_1.InteractionCommand.click,
                mousePosition: ['window', 'document', ['querySelector', 'a']],
            },
        ]);
        await tab.waitForLocation('change');
        await tab.waitForLoad(Location_1.LoadStatus.DomContentLoaded);
        const localContent = await tab.execJsPath([
            'document',
            ['querySelector', '#local'],
            'textContent',
        ]);
        expect(localContent.value).toBe('changed');
        await tab.close();
    });
    // NOTE: Chrome 120 no longer supports localstorage set from a frame
    it('should store cross domain domStorage items', async () => {
        // a reserved .test name (RFC 2606): the second session installs this origin's storage, and the proxy
        // can't reach a real site while it does (#119)
        let profile;
        {
            const meta = await connection.createSession();
            const tab = Session_1.default.getTab(meta);
            const session = tab.session;
            hero_testing_1.Helpers.needsClosing.push(session);
            session.mitmRequestSession.interceptorHandlers.push({
                urls: ['https://ulixee.test/*'],
                types: [],
                handlerFn(url, type, request, response) {
                    response.end(`<html><body><p>frame body</p>
<script>
localStorage.setItem('cross', '1');
</script>
</body>
</html>`);
                    return true;
                },
            });
            await tab.goto(`https://ulixee.test/`);
            await tab.waitForLoad('AllContentLoaded');
            profile = await tab.session.exportUserProfile();
            expect(profile.storage['https://ulixee.test']?.localStorage).toHaveLength(1);
            await session.close();
        }
        {
            const meta = await connection.createSession({
                userProfile: profile,
            });
            const tab = Session_1.default.getTab(meta);
            const session = tab.session;
            hero_testing_1.Helpers.needsClosing.push(session);
            session.mitmRequestSession.interceptorHandlers.push({
                urls: ['https://ulixee.test/*'],
                types: [],
                handlerFn(url, type, request, response) {
                    response.end(`<html>
<div id="cross"></div>
<body>
<script>
    document.querySelector('#cross').innerHTML = localStorage.getItem('cross');
</script>
</body>
</html>`);
                    return true;
                },
            });
            await tab.goto(`https://ulixee.test/`);
            await tab.waitForLoad('DomContentLoaded');
            const localContent = await tab.execJsPath([
                'document',
                ['querySelector', '#cross'],
                'textContent',
            ]);
            expect(localContent.value).toBe('1');
        }
    });
});
describe('UserProfile IndexedDb tests', () => {
    it('should not fail on an empty db', async () => {
        koaServer.get('/dbfail', ctx => {
            ctx.body = `<body>
<h1>db page</h1>
<script>
    const openDBRequest = indexedDB.open('dbfail', 1);
    openDBRequest.onupgradeneeded = function() {

         document.body.classList.add('ready');


    }
</script>
</body>`;
        });
        {
            const meta = await connection.createSession();
            const tab = Session_1.default.getTab(meta);
            hero_testing_1.Helpers.needsClosing.push(tab.session);
            await tab.goto(`${koaServer.baseUrl}/dbfail`);
            await tab.waitForLoad('PaintingStable');
            await hero_testing_1.Helpers.waitForElement(['document', ['querySelector', 'body.ready']], tab.mainFrameEnvironment);
            const profile = await tab.session.exportUserProfile();
            expect(profile).toBeTruthy();
            expect(profile.storage[koaServer.baseUrl]).toBeTruthy();
            expect(profile.storage[koaServer.baseUrl].indexedDB).toHaveLength(0);
        }
    });
    it('exports IndexedDB records of an origin the session left (#204)', async () => {
        koaServer.get('/db204', ctx => {
            ctx.body = `<body><script>
  const request = indexedDB.open('db204', 1);
  request.onupgradeneeded = event => {
    const db = event.target.result;
    const store = db.createObjectStore('records', { keyPath: 'id' });
    store.transaction.oncomplete = () => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').add({ id: 1, name: 'kept after leaving' });
      tx.oncomplete = () => document.body.classList.add('ready');
    };
  };
</script></body>`;
        });
        koaServer.get('/db204-read', ctx => {
            ctx.body = `<body><div id="records"></div><script>
  indexedDB.open('db204', 1).onsuccess = event => {
    const query = event.target.result.transaction('records').objectStore('records').getAll();
    query.onsuccess = () => {
      document.querySelector('#records').textContent = JSON.stringify(query.result);
      document.body.classList.add('ready');
    };
  };
</script></body>`;
        });
        koaServer.get('/elsewhere', ctx => {
            ctx.body = '<body>another origin</body>';
        });
        const otherOrigin = koaServer.baseUrl.replace('localhost', '127.0.0.1');
        let profile;
        {
            const meta = await connection.createSession();
            const tab = Session_1.default.getTab(meta);
            hero_testing_1.Helpers.needsClosing.push(tab.session);
            await tab.goto(`${koaServer.baseUrl}/db204`);
            await hero_testing_1.Helpers.waitForElement(['document', ['querySelector', 'body.ready']], tab.mainFrameEnvironment);
            // give the change events time to arrive before the page leaves the origin
            await new Promise(resolve => setTimeout(resolve, 1e3));
            await tab.goto(`${otherOrigin}/elsewhere`);
            await tab.waitForLoad('DomContentLoaded');
            profile = await tab.session.exportUserProfile();
            const db = profile.storage[koaServer.baseUrl]?.indexedDB.find(x => x.name === 'db204');
            expect(db?.data?.records).toHaveLength(1);
            await tab.session.close();
        }
        {
            const meta = await connection.createSession({ userProfile: profile });
            const tab = Session_1.default.getTab(meta);
            hero_testing_1.Helpers.needsClosing.push(tab.session);
            await tab.goto(`${koaServer.baseUrl}/db204-read`);
            await hero_testing_1.Helpers.waitForElement(['document', ['querySelector', 'body.ready']], tab.mainFrameEnvironment);
            await expect(tab.getJsValue(`document.querySelector('#records').textContent`)).resolves.toBe(JSON.stringify([{ id: 1, name: 'kept after leaving' }]));
        }
    }, 60e3);
    it('should be able to save and restore an indexed db', async () => {
        koaServer.get('/db', ctx => {
            ctx.body = `<body>
<h1>db page</h1>
<script>
    const openDBRequest = indexedDB.open('db1', 1);
    openDBRequest.onupgradeneeded = function(ev) {
      const db = ev.target.result;
      const store1 = db.createObjectStore('store1', {
        keyPath: 'id',
        autoIncrement: false
      });
      store1.createIndex('store1_index1', ['child','name'], {
        unique: false,
      });
      store1.createIndex('store1_index2', 'id', {
        unique: true,
      });


      db.createObjectStore('store2');
      function createStore2() {
        const insertStore = db
          .transaction('store2', 'readwrite')
          .objectStore('store2');
        insertStore.add(new Date(), '1');
        insertStore.transaction.oncomplete = () => {
         document.body.classList.add('ready');
        }
      }

      store1.transaction.oncomplete = function() {
        const insertStore = db
          .transaction('store1', 'readwrite')
          .objectStore('store1');
        insertStore.add({ id: 1, child: { name: 'Richard', age: new Date() }});
        insertStore.add({ id: 2, child: { name: 'Jill' } });
        insertStore.transaction.oncomplete = () => {
          createStore2();
        }
      };

    }
</script>
</body>`;
        });
        koaServer.get('/dbrestore', ctx => {
            ctx.body = `<body>
<div id="records"></div>
<div id="richard"></div>
<div id="date-type"></div>
<script>
  function ready(){
    document.body.classList.add('ready');
  }
  const openDBRequest = indexedDB.open('db1', 1);
  openDBRequest.onsuccess = function(ev) {
    const db = ev.target.result;
    const tx = db.transaction('store1', 'readonly').objectStore('store1');

    const recordQuery = tx.getAll();

    const completed = new Set();
    recordQuery.onsuccess = function({ target }) {
      document.querySelector('#records').innerHTML = JSON.stringify(target.result);
      completed.add('records');
      if (completed.size === 2) {
        ready();
      }
    };

    const indexQuery = tx.index('store1_index2').get(1);
    indexQuery.onsuccess = function({ target }) {
      document.querySelector('#richard').innerHTML = JSON.stringify(target.result);
      document.querySelector('#date-type').innerHTML = target.result.child.age.constructor.name;
      completed.add('richard');
      if (completed.size === 2) {
        ready();
      }
    };
  }
</script>
</body>`;
        });
        let profile;
        {
            const meta = await connection.createSession();
            const tab = Session_1.default.getTab(meta);
            hero_testing_1.Helpers.needsClosing.push(tab.session);
            await tab.goto(`${koaServer.baseUrl}/db`);
            await tab.waitForLoad('PaintingStable');
            await hero_testing_1.Helpers.waitForElement(['document', ['querySelector', 'body.ready']], tab.mainFrameEnvironment);
            profile = await tab.session.exportUserProfile();
            expect(profile.storage[koaServer.baseUrl]?.indexedDB).toHaveLength(1);
            const db = profile.storage[koaServer.baseUrl]?.indexedDB[0];
            expect(db.name).toBe('db1');
            expect(db.version).toBe(1);
            expect(db.objectStores).toHaveLength(2);
            expect(db.objectStores[0].name).toBe('store1');
            expect(db.objectStores[0].keyPath).toBe('id');
            expect(db.objectStores[0].indexes).toHaveLength(2);
            expect(db.objectStores[0].indexes[0].keyPath).toStrictEqual(['child', 'name']);
            expect(db.objectStores[1].name).toBe('store2');
            expect(db.objectStores[1].keyPath).not.toBeTruthy();
            expect(db.data.store1).toHaveLength(2);
            expect(db.data.store2).toHaveLength(1);
        }
        {
            const meta = await connection.createSession({
                userProfile: profile,
            });
            const tab = Session_1.default.getTab(meta);
            hero_testing_1.Helpers.needsClosing.push(tab.session);
            await tab.goto(`${koaServer.baseUrl}/dbrestore`);
            await tab.waitForLoad('PaintingStable');
            await hero_testing_1.Helpers.waitForElement(['document', ['querySelector', 'body.ready']], tab.mainFrameEnvironment);
            const recordsJson = await tab.execJsPath([
                'document',
                ['querySelector', '#records'],
                'textContent',
            ]);
            const records = JSON.parse(recordsJson.value);
            expect(records).toHaveLength(2);
            expect(records[0].child.name).toBe('Richard');
            const indexLookupJson = await tab.execJsPath([
                'document',
                ['querySelector', '#richard'],
                'textContent',
            ]);
            const indexLookup = JSON.parse(indexLookupJson.value);
            expect(indexLookup.id).toBe(1);
            const typePreservation = await tab.execJsPath([
                'document',
                ['querySelector', '#date-type'],
                'textContent',
            ]);
            expect(typePreservation.value).toBe('Date');
        }
    });
});
//# sourceMappingURL=user-profile.test.js.map