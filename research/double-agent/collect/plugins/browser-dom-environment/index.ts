import IRequestContext from '@double-agent/collect/interfaces/IRequestContext';
import { createPromise, IResolvablePromise } from '@double-agent/collect/lib/PromiseUtils';
import Plugin, { IPluginPage } from '@double-agent/collect/lib/Plugin';
import Document from '@double-agent/collect/lib/Document';
import { DomainType } from '@double-agent/collect/lib/DomainUtils';
import { IProfileData } from './interfaces/IProfile';
import PageNames from './interfaces/PageNames';
import { iframePage, waitForIframe } from './lib/iframeScripts';
import { loadServiceWorker, serviceWorkerScript } from './lib/serviceWorkerScripts';
import { loadSharedWorker, sharedWorkerScript } from './lib/sharedWorkerScripts';
import { dedicatedWorkerScript, loadDedicatedWorker } from './lib/dedicatedWorkerScripts';
import loadDomExtractorScript, { IDomExtractorPageMeta } from './lib/loadDomExtractorScript';

export default class BrowserDomPlugin extends Plugin {
  // the main window over http and https, plus three workers and three iframes over https
  public override outputFiles = 8;
  private pendingByKey: { [key: string]: IResolvablePromise } = {};

  public initialize() {
    this.registerRoute('allHttp1', '/', this.loadScript);
    this.registerRoute('allHttp1', '/save', this.save);
    this.registerRoute('allHttp1', '/dump-failed', this.handleDumpFailed);
    this.registerRoute('allHttp1', '/dom-extractor-stall', this.handleStallLog);
    this.registerRoute('allHttp1', '/load-dedicated-worker', this.loadDedicatedWorker);
    this.registerRoute('allHttp1', '/dedicated-worker.js', dedicatedWorkerScript);
    this.registerRoute('allHttp1', '/load-service-worker', this.loadServiceWorker);
    this.registerRoute('allHttp1', '/service-worker.js', serviceWorkerScript);
    this.registerRoute('allHttp1', '/load-shared-worker', this.loadSharedWorker);
    this.registerRoute('allHttp1', '/shared-worker.js', sharedWorkerScript);
    this.registerRoute('allHttp1', '/load-iframe', this.loadIFrame);
    this.registerRoute('allHttp1', '/load-iframe-sandbox', this.loadIFrameSandbox);
    this.registerRoute('allHttp1', '/load-iframe-cross-domain', this.loadIFrameCrossDomain);
    this.registerRoute('allHttp1', '/iframe', iframePage);
    this.registerRoute('allHttp1', '/wait-until-finished', this.waitUntilFinished);
    this.registerRoute('allHttp1', '/wait-until-finished.js', this.waitUntilFinishedJs);

    const pages: IPluginPage[] = [];
    ['http', 'https'].forEach(protocol => {
      pages.push({
        route: this.routes[protocol]['/'],
        waitForReady: true,
        name: PageNames.BrowserDom,
      });
    });
    // each scope a detector can compare with the main window, over https only (a dump takes a while)
    const scopePages: [string, PageNames][] = [
      ['/load-dedicated-worker', PageNames.DedicatedWorkerDom],
      ['/load-shared-worker', PageNames.SharedWorkerDom],
      ['/load-service-worker', PageNames.ServiceWorkerDom],
      ['/load-iframe', PageNames.IFrameDom],
      ['/load-iframe-sandbox', PageNames.IFrameSandboxDom],
      ['/load-iframe-cross-domain', PageNames.IFrameCrossDomainDom],
    ];
    for (const [path, name] of scopePages) {
      pages.push({ route: this.routes.https[path], waitForReady: true, name });
    }
    this.registerPages(...pages);
  }

  // A closed session's pages won't save: its waits end with an error
  public override async closeServersForSession(sessionId: string): Promise<void> {
    await super.closeServersForSession(sessionId);
    for (const key of Object.keys(this.pendingByKey)) {
      if (!key.startsWith(`${sessionId}:`)) continue;
      this.pendingByKey[key].reject(new Error('The session closed before the page saved'));
      delete this.pendingByKey[key];
    }
  }

  private loadScript(ctx: IRequestContext) {
    const document = new Document(ctx);
    const pageMeta: IDomExtractorPageMeta = {
      saveToUrl: ctx.buildUrl('/save'),
      pageUrl: ctx.url.href,
      pageHost: ctx.url.host,
      pageName: PageNames.BrowserDom,
      debugToConsole: process.env.DOM_CONSOLE === '1',
      stallLogUrl: ctx.buildUrl('/dom-extractor-stall'),
    };
    document.injectBodyTag(`
      <script type="text/javascript">
        ${loadDomExtractorScript()};
        window.pageQueue.push(new DomExtractor('window', ${JSON.stringify(pageMeta)}).runAndSave());
      </script>
    `);
    this.addWaitIfNeeded(document, ctx);
    ctx.res.end(document.html);
  }

  private loadServiceWorker(ctx: IRequestContext) {
    const document = new Document(ctx);
    document.injectBodyTag(`${loadServiceWorker(ctx)}`);
    this.addWaitIfNeeded(document, ctx);
    ctx.res.end(document.html);
  }

  private loadDedicatedWorker(ctx: IRequestContext) {
    const document = new Document(ctx);
    document.injectBodyTag(`${loadDedicatedWorker(ctx)}`);
    this.addWaitIfNeeded(document, ctx);
    ctx.res.end(document.html);
  }

  private loadSharedWorker(ctx: IRequestContext) {
    const document = new Document(ctx);
    document.injectBodyTag(`${loadSharedWorker(ctx)}`);
    this.addWaitIfNeeded(document, ctx);

    ctx.res.end(document.html);
  }

  private loadIFrame(ctx: IRequestContext) {
    const document = new Document(ctx);
    const testPath = `/iframe?page-name=${PageNames.IFrameDom}`;
    document.injectBodyTag(`<iframe src='${ctx.buildUrl(testPath)}'></iframe>`);
    document.injectBodyTag(waitForIframe());
    this.addWaitIfNeeded(document, ctx);
    ctx.res.end(document.html);
  }

  private loadIFrameSandbox(ctx: IRequestContext) {
    const document = new Document(ctx);
    const testPath = `/iframe?page-name=${PageNames.IFrameSandboxDom}`;
    document.injectBodyTag(
      `<iframe src='${ctx.buildUrl(testPath)}' sandbox="allow-scripts allow-same-origin"></iframe>`,
    );
    document.injectBodyTag(waitForIframe());
    this.addWaitIfNeeded(document, ctx);
    ctx.res.end(document.html);
  }

  private loadIFrameCrossDomain(ctx: IRequestContext) {
    const document = new Document(ctx);
    const testPath = `/iframe?page-name=${PageNames.IFrameCrossDomainDom}`;
    document.injectBodyTag(
      `<iframe src='${ctx.buildUrl(
        testPath,
        DomainType.CrossDomain,
      )}' sandbox="allow-scripts"></iframe>`,
    );
    document.injectBodyTag(waitForIframe());
    this.addWaitIfNeeded(document, ctx);
    ctx.res.end(document.html);
  }

  private async save(ctx: IRequestContext) {
    const pageName = ctx.req.headers['page-name'] || PageNames.BrowserDom;
    const pendingKey = this.getPendingKey(ctx, pageName as string);

    let filenameSuffix = ctx.url.protocol.replace(':', '');
    if (pageName === PageNames.ServiceWorkerDom) {
      filenameSuffix += '-service-worker';
    } else if (pageName === PageNames.SharedWorkerDom) {
      filenameSuffix += '-shared-worker';
    } else if (pageName === PageNames.DedicatedWorkerDom) {
      filenameSuffix += '-dedicated-worker';
    } else if (pageName === PageNames.IFrameDom) {
      filenameSuffix += '-iframe';
    } else if (pageName === PageNames.IFrameSandboxDom) {
      filenameSuffix += '-iframe-sandbox';
    } else if (pageName === PageNames.IFrameCrossDomainDom) {
      filenameSuffix += '-iframe-cross-domain';
    }
    const profileData = ctx.requestDetails.bodyJson as IProfileData;
    ctx.session.savePluginProfileData<IProfileData>(this, profileData, { filenameSuffix });
    this.pendingByKey[pendingKey]?.resolve();
    // the cross-domain iframe saves from an opaque origin; without this its fetch fails
    if (ctx.req.headers.origin) {
      ctx.res.setHeader('Access-Control-Allow-Origin', ctx.req.headers.origin);
      ctx.res.setHeader('Vary', 'Origin');
    }
    ctx.res.end();
  }

  // The page can't make its dump (eg its service worker didn't register): a wait for it ends with an error
  private handleDumpFailed(ctx: IRequestContext) {
    const pageName = ctx.req.headers['page-name'] || PageNames.BrowserDom;
    const pendingKey = this.getPendingKey(ctx, pageName as string);
    this.pendingByKey[pendingKey]?.reject(new Error(`The ${pageName} page could not make its dump`));
    delete this.pendingByKey[pendingKey];
    ctx.res.end();
  }

  private async handleStallLog(ctx: IRequestContext) {
    const pageName = ctx.req.headers['page-name'] || PageNames.BrowserDom;
    const pendingKey = this.getPendingKey(ctx, pageName as string);
    const body = ctx.requestDetails.bodyJson as { path?: string; pageName?: string };
    const path = body?.path ? String(body.path) : '';
    if (path) {
      console.warn('[dom-extractor-stall]', pendingKey, ctx.url.href, path);
    } else {
      console.warn('[dom-extractor-stall]', pendingKey, ctx.url.href);
    }
    ctx.res.end();
  }

  // Answers once the page saves its dump. Only the pages above save one: a wait for another name gets 400.
  private async waitUntilFinished(ctx: IRequestContext) {
    const pageName = ctx.url.searchParams.get('pageName') || PageNames.BrowserDom;
    if (!(Object.values(PageNames) as string[]).includes(pageName)) {
      ctx.res.writeHead(400).end();
      return;
    }
    const pendingKey = this.getPendingKey(ctx, pageName);
    // a second wait for the same page ends with the first
    if (!this.pendingByKey[pendingKey] || this.pendingByKey[pendingKey].isResolved) {
      this.pendingByKey[pendingKey] = createPromise();
    }
    await this.pendingByKey[pendingKey].promise;
    ctx.res.end();
  }

  private async waitUntilFinishedJs(ctx: IRequestContext) {
    const pendingKey = ctx.url.searchParams.get('pendingKey');
    await this.pendingByKey[pendingKey]?.promise;
    delete this.pendingByKey[pendingKey];
    ctx.res.writeHead(200, { 'Content-Type': 'application/javascript' });
    ctx.res.end('');
  }

  private addWaitIfNeeded(document: Document, ctx: IRequestContext) {
    const pendingKey = this.getPendingKey(ctx, ctx.page.name);
    if (this.pendingByKey[pendingKey]) {
      document.injectFooterTag(
        `<script src="${ctx.buildUrl(
          `/wait-until-finished.js?pendingKey=${pendingKey}`,
        )}"></script>`,
      );
    }
  }

  private getPendingKey(ctx: IRequestContext, pageName: string) {
    return `${ctx.session.id}:${ctx.url.protocol}:${pageName}`;
  }
}
