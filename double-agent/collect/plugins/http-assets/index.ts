import * as fs from 'fs';
import Plugin, { IPluginPage } from '@double-agent/collect/lib/Plugin';
import IRequestContext from '@double-agent/collect/interfaces/IRequestContext';
import Document from '@double-agent/collect/lib/Document';
import { DomainType } from '@double-agent/collect/lib/DomainUtils';
import ResourceType from '@double-agent/collect/interfaces/ResourceType';
import { IProfileData } from './interfaces/IProfile';
import {
  backForwardPage,
  backPage,
  formPage,
  formTargetPage,
  reloadPage,
  requestTypes,
  requestTypesPage,
  sendEarlyHintsPage,
  sendRequestType,
} from './requestTypes';

const contentTypeByPath = {
  '/test.js': 'application/javascript',
  '/test.css': 'text/css',
  '/test.svg': 'image/svg+xml',
  '/test.png': 'image/png',
  '/test.ttf': 'font/ttf',
  '/test.mp3': 'audio/mpeg',
  '/test.webm': 'video/webm',
  '/css-background.png': 'image/png',
};

const cachedAssetsByPath: { [path: string]: Buffer } = {};

export default class HttpHeadersPlugin extends Plugin {
  public initialize() {
    this.registerRoute('all', '/', this.sendDocument);

    this.registerRoute('all', '/test.js', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
    this.registerRoute('all', '/test.css', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
    this.registerRoute('all', '/test.svg', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
    this.registerRoute('all', '/test.png', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
    this.registerRoute('all', '/test.mp3', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
    this.registerRoute(
      'all',
      '/test.webm',
      this.saveHeadersAndSendAsset,
      this.savePreflightHeaders,
    );
    this.registerRoute('all', '/test.ttf', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
    this.registerRoute(
      'all',
      '/css-background.png',
      this.saveHeadersAndSendAsset,
      this.savePreflightHeaders,
    );

    // other kinds of request, over https only: several need a secure context (service workers, compression
    // dictionaries)
    for (const protocol of ['https', 'http2'] as const) {
      for (const path of Object.keys(requestTypes)) {
        this.registerRoute(protocol, path, this.saveAndSendRequestType);
      }
      this.registerRoute(protocol, '/request-types', this.sendHtml(requestTypesPage));
      this.registerRoute(protocol, '/reload', this.saveAfterFirst(ResourceType.Reload, reloadPage));
      this.registerRoute(
        protocol,
        '/back-forward',
        this.saveAfterFirst(ResourceType.BackForward, backForwardPage),
      );
      this.registerRoute(protocol, '/rt/back', this.sendHtml(backPage));
      this.registerRoute(protocol, '/form', this.sendHtml(formPage));
      this.registerRoute(protocol, '/form-target', this.saveFormTarget);
    }
    this.registerRoute('http2', '/early-hints', sendEarlyHintsPage);

    const pages: IPluginPage[] = [];

    ['http', 'https', 'http2'].forEach(protocol => {
      pages.push({ route: this.routes[protocol]['/'], waitForReady: true });
    });
    for (const protocol of ['https', 'http2'] as const) {
      const routes = this.routes[protocol];
      pages.push(
        { route: routes['/request-types'], waitForReady: true },
        { route: routes['/reload'], waitForReady: true },
        { route: routes['/back-forward'], waitForReady: true },
        { route: routes['/form'], clickNext: true },
        { route: routes['/form-target'], waitForReady: true },
      );
    }
    pages.push({ route: this.routes.http2['/early-hints'], waitForReady: true });

    this.registerPages(...pages);
  }

  private readonly requestCountBySessionPath = new Map<string, number>();

  public override async closeServersForSession(sessionId: string): Promise<void> {
    await super.closeServersForSession(sessionId);
    for (const key of this.requestCountBySessionPath.keys()) {
      if (key.startsWith(`${sessionId}:`)) this.requestCountBySessionPath.delete(key);
    }
  }

  public saveAndSendRequestType(ctx: IRequestContext): void {
    const pathname = ctx.url.pathname.replace(`/${this.id}`, '');
    saveHeadersToProfile(this, ctx, requestTypes[pathname].type);
    cachedAssetsByPath['/rt/icon.png'] ??= fs.readFileSync(`${__dirname}/public/test.png`);
    sendRequestType(ctx, pathname, cachedAssetsByPath['/rt/icon.png']);
  }

  // the page is saved from its second request on (the reload, or the back navigation)
  private saveAfterFirst(
    resourceType: ResourceType,
    html: (ctx: IRequestContext) => string,
  ): (ctx: IRequestContext) => void {
    return (ctx: IRequestContext) => {
      const key = `${ctx.session.id}:${ctx.server.protocol}:${ctx.url.pathname}`;
      const count = (this.requestCountBySessionPath.get(key) ?? 0) + 1;
      this.requestCountBySessionPath.set(key, count);
      if (count > 1) saveHeadersToProfile(this, ctx, resourceType);
      sendNoStoreHtml(ctx, html(ctx));
    };
  }

  private saveFormTarget(ctx: IRequestContext): void {
    // A runner opens this page directly when the form didn't navigate (no referer): only the form's request counts.
    const referer = ctx.req.headers.referer;
    if (referer && new URL(referer).pathname.endsWith('/form')) {
      saveHeadersToProfile(this, ctx, ResourceType.FormNavigation);
    }
    sendNoStoreHtml(ctx, formTargetPage(ctx));
  }

  private sendHtml(html: (ctx: IRequestContext) => string): (ctx: IRequestContext) => void {
    return (ctx: IRequestContext) => sendNoStoreHtml(ctx, html(ctx));
  }

  public sendDocument(ctx: IRequestContext): void {
    const document = new Document(ctx);
    for (const domainType of [
      DomainType.MainDomain,
      DomainType.SubDomain,
      DomainType.CrossDomain,
    ]) {
      document.injectHeadTag(`<script src="${ctx.buildUrl('/test.js', domainType)}"></script>`);
      document.injectHeadTag(
        `<link rel="stylesheet" type="text/css" href="${ctx.buildUrl('/test.css', domainType)}" />`,
      );
      document.injectBodyTag(`<img src="${ctx.buildUrl('/test.png', domainType)}" />`);
      document.injectBodyTag(`<img src="${ctx.buildUrl('/test.svg', domainType)}" />`);
      document.injectBodyTag(
        `<audio controls src="${ctx.buildUrl('/test.mp3', domainType)}"></audio>`,
      );
      document.injectBodyTag(`<video controls width="250">
    <source src="${ctx.buildUrl('/test.webm', domainType)}" type="video/webm">
</video>`);
    }
    ctx.res.end(document.html);
  }

  public savePreflightHeaders(ctx: IRequestContext): void {
    saveHeadersToProfile(this, ctx);
  }

  public saveHeadersAndSendAsset(ctx: IRequestContext): void {
    saveHeadersToProfile(this, ctx);

    const pathname = ctx.url.pathname.replace(`/${this.id}`, '');
    cachedAssetsByPath[pathname] ??= fs.readFileSync(`${__dirname}/public${pathname}`);

    let assetContents: any = cachedAssetsByPath[pathname];
    if (pathname === '/test.css') {
      const imagePath = '/css-background.png';
      const fontPath = '/test.ttf';
      assetContents = assetContents
        .toString()
        .replace(imagePath, ctx.buildUrl(imagePath, DomainType.MainDomain))
        .replace(fontPath, ctx.buildUrl(fontPath, DomainType.MainDomain));
    }

    ctx.res.writeHead(200, { 'Content-Type': contentTypeByPath[pathname] });
    ctx.res.end(assetContents);
  }
}

/////// /////////////////

function sendNoStoreHtml(ctx: IRequestContext, html: string): void {
  ctx.res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
  ctx.res.end(html);
}

function saveHeadersToProfile(
  plugin: Plugin,
  ctx: IRequestContext,
  resourceTypeOverride?: ResourceType,
): void {
  const pathname = ctx.url.pathname;
  const { domainType, originType, method, referer } = ctx.requestDetails;
  const resourceType = resourceTypeOverride ?? ctx.requestDetails.resourceType;
  const protocol = ctx.server.protocol;
  const pageName = undefined;
  const rawHeaders: string[][] = [];
  for (let i = 0; i < ctx.req.rawHeaders.length; i += 2) {
    const key = ctx.req.rawHeaders[i];
    const value = ctx.req.rawHeaders[i + 1];
    rawHeaders.push([key, value]);
  }

  const profileData = ctx.session.getPluginProfileData<IProfileData>(plugin, []);
  profileData.push({
    pageName,
    method,
    protocol,
    isRedirect: ctx.page?.isRedirect ?? false,
    domainType,
    originType,
    resourceType,
    pathname,
    referer,
    rawHeaders,
  });
  ctx.session.savePluginProfileData<IProfileData>(plugin, profileData, { keepInMemory: true });
}
