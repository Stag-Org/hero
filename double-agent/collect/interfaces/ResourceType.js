"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
var ResourceType;
(function (ResourceType) {
    ResourceType["Document"] = "Document";
    ResourceType["WebsocketUpgrade"] = "WebsocketUpgrade";
    ResourceType["Ico"] = "Ico";
    ResourceType["Preflight"] = "Preflight";
    ResourceType["Script"] = "Script";
    ResourceType["Stylesheet"] = "Stylesheet";
    ResourceType["XHR"] = "XHR";
    ResourceType["Fetch"] = "Fetch";
    ResourceType["Image"] = "Image";
    ResourceType["Media"] = "Media";
    ResourceType["Font"] = "Font";
    ResourceType["Other"] = "Other";
    // request kinds the http-assets plugin's request-types pages make (#146)
    ResourceType["Preload"] = "Preload";
    ResourceType["ModulePreload"] = "ModulePreload";
    ResourceType["Prefetch"] = "Prefetch";
    ResourceType["SpeculationPrefetch"] = "SpeculationPrefetch";
    ResourceType["SpeculationPrerender"] = "SpeculationPrerender";
    ResourceType["KeepaliveFetch"] = "KeepaliveFetch";
    ResourceType["Beacon"] = "Beacon";
    ResourceType["EventSource"] = "EventSource";
    ResourceType["WorkerScript"] = "WorkerScript";
    ResourceType["WorkerFetch"] = "WorkerFetch";
    ResourceType["ServiceWorkerScript"] = "ServiceWorkerScript";
    ResourceType["DictionaryFetch"] = "DictionaryFetch";
    ResourceType["Favicon"] = "Favicon";
    ResourceType["Download"] = "Download";
    ResourceType["EarlyHint"] = "EarlyHint";
    ResourceType["Reload"] = "Reload";
    ResourceType["BackForward"] = "BackForward";
    ResourceType["FormNavigation"] = "FormNavigation";
})(ResourceType || (ResourceType = {}));
exports.default = ResourceType;
//# sourceMappingURL=ResourceType.js.map