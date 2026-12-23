"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const fs = require("fs");
const Plugin_1 = require("@double-agent/collect/lib/Plugin");
const Document_1 = require("@double-agent/collect/lib/Document");
const DomainUtils_1 = require("@double-agent/collect/lib/DomainUtils");
const ResourceType_1 = require("@double-agent/collect/interfaces/ResourceType");
const requestTypes_1 = require("./requestTypes");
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
const cachedAssetsByPath = {};
class HttpHeadersPlugin extends Plugin_1.default {
    constructor() {
        super(...arguments);
        this.requestCountBySessionPath = new Map();
    }
    initialize() {
        this.registerRoute('all', '/', this.sendDocument);
        this.registerRoute('all', '/test.js', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
        this.registerRoute('all', '/test.css', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
        this.registerRoute('all', '/test.svg', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
        this.registerRoute('all', '/test.png', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
        this.registerRoute('all', '/test.mp3', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
        this.registerRoute('all', '/test.webm', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
        this.registerRoute('all', '/test.ttf', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
        this.registerRoute('all', '/css-background.png', this.saveHeadersAndSendAsset, this.savePreflightHeaders);
        // other kinds of request, over https only: several need a secure context (service workers, compression
        // dictionaries)
        for (const protocol of ['https', 'http2']) {
            for (const path of Object.keys(requestTypes_1.requestTypes)) {
                this.registerRoute(protocol, path, this.saveAndSendRequestType);
            }
            this.registerRoute(protocol, '/request-types', this.sendHtml(requestTypes_1.requestTypesPage));
            this.registerRoute(protocol, '/reload', this.saveAfterFirst(ResourceType_1.default.Reload, requestTypes_1.reloadPage));
            this.registerRoute(protocol, '/back-forward', this.saveAfterFirst(ResourceType_1.default.BackForward, requestTypes_1.backForwardPage));
            this.registerRoute(protocol, '/rt/back', this.sendHtml(requestTypes_1.backPage));
            this.registerRoute(protocol, '/form', this.sendHtml(requestTypes_1.formPage));
            this.registerRoute(protocol, '/form-target', this.saveFormTarget);
        }
        this.registerRoute('http2', '/early-hints', requestTypes_1.sendEarlyHintsPage);
        const pages = [];
        ['http', 'https', 'http2'].forEach(protocol => {
            pages.push({ route: this.routes[protocol]['/'], waitForReady: true });
        });
        for (const protocol of ['https', 'http2']) {
            const routes = this.routes[protocol];
            pages.push({ route: routes['/request-types'], waitForReady: true }, { route: routes['/reload'], waitForReady: true }, { route: routes['/back-forward'], waitForReady: true }, { route: routes['/form'], clickNext: true }, { route: routes['/form-target'], waitForReady: true });
        }
        pages.push({ route: this.routes.http2['/early-hints'], waitForReady: true });
        this.registerPages(...pages);
    }
    async closeServersForSession(sessionId) {
        await super.closeServersForSession(sessionId);
        for (const key of this.requestCountBySessionPath.keys()) {
            if (key.startsWith(`${sessionId}:`))
                this.requestCountBySessionPath.delete(key);
        }
    }
    saveAndSendRequestType(ctx) {
        const pathname = ctx.url.pathname.replace(`/${this.id}`, '');
        saveHeadersToProfile(this, ctx, requestTypes_1.requestTypes[pathname].type);
        cachedAssetsByPath['/rt/icon.png'] ??= fs.readFileSync(`${__dirname}/public/test.png`);
        (0, requestTypes_1.sendRequestType)(ctx, pathname, cachedAssetsByPath['/rt/icon.png']);
    }
    // the page is saved from its second request on (the reload, or the back navigation)
    saveAfterFirst(resourceType, html) {
        return (ctx) => {
            const key = `${ctx.session.id}:${ctx.server.protocol}:${ctx.url.pathname}`;
            const count = (this.requestCountBySessionPath.get(key) ?? 0) + 1;
            this.requestCountBySessionPath.set(key, count);
            if (count > 1)
                saveHeadersToProfile(this, ctx, resourceType);
            sendNoStoreHtml(ctx, html(ctx));
        };
    }
    saveFormTarget(ctx) {
        // A runner opens this page directly when the form didn't navigate (no referer): only the form's request counts.
        const referer = ctx.req.headers.referer;
        if (referer && new URL(referer).pathname.endsWith('/form')) {
            saveHeadersToProfile(this, ctx, ResourceType_1.default.FormNavigation);
        }
        sendNoStoreHtml(ctx, (0, requestTypes_1.formTargetPage)(ctx));
    }
    sendHtml(html) {
        return (ctx) => sendNoStoreHtml(ctx, html(ctx));
    }
    sendDocument(ctx) {
        const document = new Document_1.default(ctx);
        for (const domainType of [
            DomainUtils_1.DomainType.MainDomain,
            DomainUtils_1.DomainType.SubDomain,
            DomainUtils_1.DomainType.CrossDomain,
        ]) {
            document.injectHeadTag(`<script src="${ctx.buildUrl('/test.js', domainType)}"></script>`);
            document.injectHeadTag(`<link rel="stylesheet" type="text/css" href="${ctx.buildUrl('/test.css', domainType)}" />`);
            document.injectBodyTag(`<img src="${ctx.buildUrl('/test.png', domainType)}" />`);
            document.injectBodyTag(`<img src="${ctx.buildUrl('/test.svg', domainType)}" />`);
            document.injectBodyTag(`<audio controls src="${ctx.buildUrl('/test.mp3', domainType)}"></audio>`);
            document.injectBodyTag(`<video controls width="250">
    <source src="${ctx.buildUrl('/test.webm', domainType)}" type="video/webm">
</video>`);
        }
        ctx.res.end(document.html);
    }
    savePreflightHeaders(ctx) {
        saveHeadersToProfile(this, ctx);
    }
    saveHeadersAndSendAsset(ctx) {
        saveHeadersToProfile(this, ctx);
        const pathname = ctx.url.pathname.replace(`/${this.id}`, '');
        cachedAssetsByPath[pathname] ??= fs.readFileSync(`${__dirname}/public${pathname}`);
        let assetContents = cachedAssetsByPath[pathname];
        if (pathname === '/test.css') {
            const imagePath = '/css-background.png';
            const fontPath = '/test.ttf';
            assetContents = assetContents
                .toString()
                .replace(imagePath, ctx.buildUrl(imagePath, DomainUtils_1.DomainType.MainDomain))
                .replace(fontPath, ctx.buildUrl(fontPath, DomainUtils_1.DomainType.MainDomain));
        }
        ctx.res.writeHead(200, { 'Content-Type': contentTypeByPath[pathname] });
        ctx.res.end(assetContents);
    }
}
exports.default = HttpHeadersPlugin;
/////// /////////////////
function sendNoStoreHtml(ctx, html) {
    ctx.res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
    ctx.res.end(html);
}
function saveHeadersToProfile(plugin, ctx, resourceTypeOverride) {
    const pathname = ctx.url.pathname;
    const { domainType, originType, method, referer } = ctx.requestDetails;
    const resourceType = resourceTypeOverride ?? ctx.requestDetails.resourceType;
    const protocol = ctx.server.protocol;
    const pageName = undefined;
    const rawHeaders = [];
    for (let i = 0; i < ctx.req.rawHeaders.length; i += 2) {
        const key = ctx.req.rawHeaders[i];
        const value = ctx.req.rawHeaders[i + 1];
        rawHeaders.push([key, value]);
    }
    const profileData = ctx.session.getPluginProfileData(plugin, []);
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
    ctx.session.savePluginProfileData(plugin, profileData, { keepInMemory: true });
}
//# sourceMappingURL=index.js.map