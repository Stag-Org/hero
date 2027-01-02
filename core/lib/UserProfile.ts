import { IFrame } from '@stag-org/unblocked-specification/agent/browser/IFrame';
import IUserProfile from '@stag-org/hero-interfaces/IUserProfile';
import IDomStorage, {
  IDomStorageForOrigin,
} from '@stag-org/unblocked-specification/agent/browser/IDomStorage';
import Log from '@stag-org/commons/lib/Logger';
import { assert } from '@stag-org/commons/lib/utils';
import Page from '@stag-org/unblocked-agent/lib/Page';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import Session from './Session';
import InjectedScripts from './InjectedScripts';
import { assertNavigationAllowed } from './NavigationUrls';

const { log } = Log(module);

// a page's IndexedDB origins with a snapshot scheduled (#204)
const scheduledIndexedDbSnapshots = new WeakMap<
  Page,
  Map<string, { pending: Promise<void>; dirty: boolean }>
>();

export default class UserProfile {
  public static async export(session: Session): Promise<IUserProfile> {
    const cookies = await session.requireBrowserContext().getCookies();

    const liveOrigins = new Set<string>();
    const exportedStorage: IDomStorage = { ...(session.options.userProfile?.storage ?? {}) };
    const aliases = new Map<string, string[]>();
    for (const key of Object.keys(exportedStorage)) {
      const origin = key.toLowerCase();
      if (origin !== key) aliases.set(origin, [...(aliases.get(origin) ?? []), key]);
    }
    for (const tab of session.tabsById.values()) {
      const page = tab.page;
      await Promise.all(
        Array.from(scheduledIndexedDbSnapshots.get(page)?.values() ?? [], x => x.pending),
      );

      for (const {
        origin,
        storageForOrigin,
        databaseNames,
        frame,
      } of await page.domStorageTracker.getStorageByOrigin()) {
        // Keep the first live tab's snapshot, including its tab-local session storage.
        if (liveOrigins.has(origin)) continue;
        const originStorage: IDomStorageForOrigin = {
          ...storageForOrigin,
          indexedDB: storageForOrigin.indexedDB.map(x => ({
            ...x,
            data: { ...x.data },
            objectStores: [...x.objectStores],
          })),
        };
        for (const alias of aliases.get(origin) ?? []) delete exportedStorage[alias];
        exportedStorage[origin] = originStorage;

        if (frame) {
          const databases = JSON.stringify(databaseNames);
          try {
            const liveData = await frame.evaluate<IDomStorageForOrigin>(
              `window.exportDomStorage(${databases})`,
              {
                isolateFromWebPageEnvironment: true,
              },
            );
            await this.captureKeyGenerators(frame, liveData);
            liveOrigins.add(origin);
            originStorage.localStorage = liveData.localStorage;
            originStorage.sessionStorage = liveData.sessionStorage;
            originStorage.indexedDB = liveData.indexedDB.filter(Boolean);
          } catch (error) {
            if (frame.isAttached && !(error instanceof CanceledPromiseError)) {
              throw error;
            }
          }
        }
      }
    }

    return <IUserProfile>{
      cookies,
      storage: exportedStorage,
      // A restored, explicit position causes a permission grant. Never persist an estimate as one.
      geolocation: session.emulationProfile.isGeolocationInferred
        ? undefined
        : session.emulationProfile.geolocation,
      locale: session.emulationProfile.locale,
      timezoneId: session.emulationProfile.timezoneId,
      userAgent: session.emulationProfile.userAgentOption,
      userAgentString: session.emulationProfile.userAgentOption?.string,
      deviceProfile: session.emulationProfile.deviceProfile,
    };
  }

  /**
   * Chrome only reads an origin's IndexedDB through a document of that origin, so a profile export
   * after the page left the origin had no records (#204). Keep a copy of the records as they change
   * instead, as localStorage is kept from its change events.
   */
  public static onIndexedDbChanged(page: Page, securityOrigin: string): void {
    let scheduled = scheduledIndexedDbSnapshots.get(page);
    if (!scheduled) {
      scheduled = new Map();
      scheduledIndexedDbSnapshots.set(page, scheduled);
    }
    const active = scheduled.get(securityOrigin);
    if (active) {
      active.dirty = true;
      return;
    }
    const job = { dirty: false, pending: Promise.resolve() };
    scheduled.set(securityOrigin, job);
    job.pending = (async () => {
      try {
        do {
          job.dirty = false;
          try {
            await UserProfile.snapshotIndexedDb(page, securityOrigin);
          } catch (error) {
            if (error instanceof CanceledPromiseError) return;
            log.info('UserProfile.snapshotIndexedDbError', { error, sessionId: null });
          }
        } while (job.dirty && !page.isClosed);
      } finally {
        scheduled.delete(securityOrigin);
      }
    })();
  }

  public static async snapshotIndexedDb(page: Page, securityOrigin: string): Promise<void> {
    if (page.isClosed) return;
    const storage = page.domStorageTracker.storageByOrigin[securityOrigin];
    if (!storage?.indexedDB.length) return;
    const frame = page.frames.find(x => x.securityOrigin === securityOrigin && x.isAttached);
    if (!frame) return;

    const databaseNames = JSON.stringify(storage.indexedDB.map(x => x.name));
    const liveData = await frame.evaluate<IDomStorageForOrigin>(
      `window.exportDomStorage(${databaseNames})`,
      { isolateFromWebPageEnvironment: true },
    );
    await this.captureKeyGenerators(frame, liveData);
    for (const db of liveData.indexedDB.filter(Boolean)) {
      const index = storage.indexedDB.findIndex(x => x.name === db.name);
      if (index >= 0) storage.indexedDB[index] = db;
      else storage.indexedDB.push(db);
    }
  }

  private static async captureKeyGenerators(
    frame: IFrame,
    data: IDomStorageForOrigin,
  ): Promise<void> {
    for (const db of data.indexedDB.filter(Boolean)) {
      for (const store of db.objectStores) {
        if (!store.autoIncrement) continue;
        const metadata = await frame.devtoolsSession.send('IndexedDB.getMetadata', {
          securityOrigin: frame.securityOrigin,
          databaseName: db.name,
          objectStoreName: store.name,
        });
        store.keyGeneratorValue = metadata.keyGeneratorValue;
      }
    }
  }

  public static async installCookies(session: Session): Promise<UserProfile> {
    const { userProfile } = session;
    assert(userProfile, 'UserProfile exists');

    // checked by the assert above
    const { storage, cookies } = userProfile!;
    const origins = Object.keys(storage ?? {});

    const hasStorage = storage && origins.length;
    if (!cookies && !hasStorage) {
      return this;
    }

    if (cookies && cookies.length) {
      await session.requireBrowserContext().addCookies(cookies, origins);
    }
    return this;
  }

  public static async installStorage(session: Session, page: Page): Promise<void> {
    const { userProfile } = session;
    const domStorage: IDomStorage = {};
    const origins: string[] = [];
    for (const [origin, storage] of Object.entries(userProfile?.storage ?? {})) {
      if (
        storage.indexedDB.length === 0 &&
        storage.sessionStorage.length === 0 &&
        storage.localStorage.length === 0
      ) {
        continue;
      }
      const og = origin.toLowerCase();
      if (!domStorage[og]) origins.push(og);
      domStorage[og] = storage;
    }
    if (!origins.length) return;
    // each origin is opened in the page below
    for (const origin of origins) assertNavigationAllowed(origin);
    const sessionId = session.id;

    const parentLogId = log.info('UserProfile.installStorage', {
      sessionId,
      storageDomains: origins?.length,
    });
    const browserContext = session.requireBrowserContext();
    // Every install request is answered from CDP below, but Chrome still preconnects to each
    // origin. Refuse those tunnels so the sites see no connection from this session (#127)
    const requestSession = session.mitmRequestSession;
    try {
      requestSession.refuseConnects = true;
      browserContext.resources.isCollecting = false;
      page.storeEventsWithoutListeners = false;

      await page.networkManager.setNetworkInterceptor(async ({ request, requestId }) => {
        const url = new URL(request.url);
        let script = '';
        const originStorage = domStorage[url.origin];
        const sessionStorage = originStorage?.sessionStorage;
        if (sessionStorage) {
          script += `
for (const [key,value] of ${toScriptJson(sessionStorage)}) {
  sessionStorage.setItem(key,value);
}\n`;
        }
        const localStorage = originStorage?.localStorage;
        if (localStorage) {
          script += `\n
for (const [key,value] of ${toScriptJson(localStorage)}) {
  localStorage.setItem(key,value);
}\n`;
        }

        let readyClass = 'ready';
        if (originStorage?.indexedDB?.length) {
          readyClass = '';
          script += `\n\n 
             ${InjectedScripts.getIndexedDbStorageRestoreScript()}
             
             const dbs = ${toScriptJson(originStorage.indexedDB)};
             restoreUserStorage(dbs).then(
               () => document.body.setAttribute('class', 'ready'),
               error => {
                 // a failed restore must end the install instead of leaving it waiting (#215)
                 document.body.setAttribute('data-restore-error', String(error?.message ?? error));
                 document.body.setAttribute('class', 'ready');
               },
             );`;
        }

        return {
          responseCode: 200,
          requestId,
          body: Buffer.from(
            `<html><head><link rel="icon" href="data:,"></head><body class="${readyClass}">
<h5>Loading UserProfile for ${url.origin}</h5>
<script>
${script}
</script>
</body></html>`,
          ).toString('base64'),
        };
      }, true);

      for (const origin of origins) {
        await page.navigate(origin);
        const restoreError = await page.mainFrame.evaluate<string | null>(
          `(async function() {
            while (!document.querySelector("body.ready")) {
              await new Promise(resolve => setTimeout(resolve, 20));
            }
            return document.body.getAttribute('data-restore-error');
          })()`,
          {
            isolateFromWebPageEnvironment: false,
            shouldAwaitExpression: true,
            returnByValue: true,
          },
        );
        if (restoreError) {
          throw new Error(
            `The user profile's IndexedDB for ${origin} could not be restored: ${restoreError}`,
          );
        }
      }

      page.mainFrame.navigations.reset();

      // clear out frame state
      await page.networkManager.setNetworkInterceptor(undefined, false);
      await page.networkManager.initialize();
      await page.navigate('about:blank');
      await page.mainFrame.waitForLifecycleEvent('load');
      page.storeEventsWithoutListeners = true;

      page.domStorageTracker.isEnabled = true;
      await page.domStorageTracker.initialize();
      // run initialization after page is initialized
      page.runPageScripts = true;
      await browserContext.initializePage(page);
    } finally {
      requestSession.refuseConnects = false;
      browserContext.resources.isCollecting = true;
      log.stats('UserProfile.installedStorage', { sessionId, parentLogId });
    }

    // The first page already holds this map. Seed it in place for future updates.
    const restoredStorage = page.domStorageTracker.storageByOrigin;
    browserContext.domStorage = restoredStorage;

    for (const [origin, originStorage] of Object.entries(domStorage)) {
      restoredStorage[origin] = {
        indexedDB: originStorage.indexedDB.map(x => ({
          ...x,
          data: { ...x.data },
          objectStores: [...x.objectStores],
        })),
        sessionStorage: originStorage.sessionStorage.map(x => [...x]),
        localStorage: originStorage.localStorage.map(x => [...x]),
      };
    }
  }
}

/**
 * JSON for a value written into an inline <script>: a stored "</script>" (or a line separator)
 * must not end or break the restore script (#214).
 */
function toScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
