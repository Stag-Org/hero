import { stringifiedTypeSerializerClass } from '@stag-org/commons/lib/TypeSerializer';
import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import * as fs from 'fs';

const pageScripts = {
  domStorage: fs.readFileSync(`${__dirname}/../injected-scripts/domStorage.js`, 'utf8'),
  indexedDbRestore: fs
    .readFileSync(`${__dirname}/../injected-scripts/indexedDbRestore.js`, 'utf8')
    .replace(/# sourceMappingURL=.*\.js\.map/g, ''),
  interactReplayer: fs.readFileSync(`${__dirname}/../injected-scripts/interactReplayer.js`, 'utf8'),
  DomAssertions: fs.readFileSync(`${__dirname}/../injected-scripts/DomAssertions.js`, 'utf8'),
  Fetcher: fs.readFileSync(`${__dirname}/../injected-scripts/Fetcher.js`, 'utf8'),
  pageEventsRecorder: fs.readFileSync(
    `${__dirname}/../injected-scripts/pageEventsRecorder.js`,
    'utf8',
  ),
};
const pageEventsCallbackName = 'paintEvents';

export const heroIncludes = `
const exports = {}; // workaround for ts adding an exports variable

${pageScripts.Fetcher};
${pageScripts.DomAssertions};

window.HERO = {
  Fetcher,
  DomAssertions,
};
`.replace(/# sourceMappingURL=.*\.js\.map/g, '');

const injectedScript = `(function installInjectedScripts() {
${heroIncludes}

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

export const CorePageInjectedScript = heroIncludes;

export default class InjectedScripts {
  public static Fetcher = `HERO.Fetcher`;
  public static PageEventsCallbackName = pageEventsCallbackName;

  public static install(
    page: IPage,
    showInteractions = false,
    devtoolsSession?: IDevtoolsSession,
  ): Promise<unknown> {
    type IInstallMarker = { [installedSymbol]?: boolean };
    if (devtoolsSession) {
      if ((devtoolsSession as IInstallMarker)[installedSymbol]) return Promise.resolve();
      (devtoolsSession as IInstallMarker)[installedSymbol] = true;
    } else if ((page as IInstallMarker)[installedSymbol]) {
      return Promise.resolve();
    }
    (page as IInstallMarker)[installedSymbol] = true;

    return Promise.all([
      page.addNewDocumentScript(
        injectedScript,
        true,
        { [pageEventsCallbackName]: null },
        devtoolsSession,
      ),
      showInteractions
        ? page.addNewDocumentScript(showInteractionScript, true, undefined, devtoolsSession)
        : null,
    ]);
  }

  public static installInteractionScript(
    page: IPage,
    isolatedFromWebPage = true,
  ): Promise<{ identifier: string }> {
    return page.addNewDocumentScript(showInteractionScript, isolatedFromWebPage);
  }

  public static getIndexedDbStorageRestoreScript(): string {
    return `(function restoreIndexedDB() {
const exports = {}; // workaround for ts adding an exports variable
${stringifiedTypeSerializerClass};
${pageScripts.indexedDbRestore};
})();`;
  }
}
