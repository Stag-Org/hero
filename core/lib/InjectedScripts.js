"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.CorePageInjectedScript = exports.heroIncludes = void 0;
const TypeSerializer_1 = require("@stag-org/commons/lib/TypeSerializer");
const fs = __importStar(require("fs"));
const pageScripts = {
    domStorage: fs.readFileSync(`${__dirname}/../injected-scripts/domStorage.js`, 'utf8'),
    indexedDbRestore: fs
        .readFileSync(`${__dirname}/../injected-scripts/indexedDbRestore.js`, 'utf8')
        .replace(/# sourceMappingURL=.*\.js\.map/g, ''),
    interactReplayer: fs.readFileSync(`${__dirname}/../injected-scripts/interactReplayer.js`, 'utf8'),
    DomAssertions: fs.readFileSync(`${__dirname}/../injected-scripts/DomAssertions.js`, 'utf8'),
    Fetcher: fs.readFileSync(`${__dirname}/../injected-scripts/Fetcher.js`, 'utf8'),
    pageEventsRecorder: fs.readFileSync(`${__dirname}/../injected-scripts/pageEventsRecorder.js`, 'utf8'),
};
const pageEventsCallbackName = 'paintEvents';
exports.heroIncludes = `
const exports = {}; // workaround for ts adding an exports variable

${pageScripts.Fetcher};
${pageScripts.DomAssertions};

window.HERO = {
  Fetcher,
  DomAssertions,
};
`.replace(/# sourceMappingURL=.*\.js\.map/g, '');
const injectedScript = `(function installInjectedScripts() {
${exports.heroIncludes}

(function installDomRecorder(callbackName) {
   ${pageScripts.pageEventsRecorder}
})('${pageEventsCallbackName}');

${pageScripts.domStorage}
})();`.replace(/# sourceMappingURL=.*\.js\.map/g, '');
const showInteractionScript = `(function installInteractionsScript() {
const exports = {}; // workaround for ts adding an exports variable

window.selfFrameIdPath = '';
if (!('blockClickAndSubmit' in window)) window.blockClickAndSubmit = false;

if (!('getNodeById' in window)) {
  window.getNodeById = function getNodeById(id) {
    if (id === null || id === undefined) return null;
    return NodeTracker.getWatchedNodeWithId(id, false);
  };
}

${pageScripts.interactReplayer};
})();`.replace(/# sourceMappingURL=.*\.js\.map/g, '');
const installedSymbol = Symbol('InjectedScripts.Installed');
exports.CorePageInjectedScript = exports.heroIncludes;
class InjectedScripts {
    static install(page, showInteractions = false, devtoolsSession) {
        if (devtoolsSession) {
            if (devtoolsSession[installedSymbol])
                return Promise.resolve();
            devtoolsSession[installedSymbol] = true;
        }
        else if (page[installedSymbol]) {
            return Promise.resolve();
        }
        page[installedSymbol] = true;
        return Promise.all([
            page.addNewDocumentScript(injectedScript, true, { [pageEventsCallbackName]: null }, devtoolsSession),
            showInteractions
                ? page.addNewDocumentScript(showInteractionScript, true, undefined, devtoolsSession)
                : null,
        ]);
    }
    static installInteractionScript(page, isolatedFromWebPage = true) {
        return page.addNewDocumentScript(showInteractionScript, isolatedFromWebPage);
    }
    static getIndexedDbStorageRestoreScript() {
        return `(function restoreIndexedDB() {
const exports = {}; // workaround for ts adding an exports variable
${TypeSerializer_1.stringifiedTypeSerializerClass};
${pageScripts.indexedDbRestore};
})();`;
    }
}
InjectedScripts.Fetcher = `HERO.Fetcher`;
InjectedScripts.PageEventsCallbackName = pageEventsCallbackName;
exports.default = InjectedScripts;
//# sourceMappingURL=InjectedScripts.js.map