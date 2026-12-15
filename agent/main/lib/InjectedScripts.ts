import * as fs from 'fs';
import { stringifiedTypeSerializerClass } from '@stag-org/commons/lib/TypeSerializer';
import FramesManager from './FramesManager';
import DevtoolsSession from './DevtoolsSession';
import { TNewDocumentCallbackFn } from '@stag-org/unblocked-specification/agent/browser/IPage';

const pageScripts = {
  NodeTracker: fs.readFileSync(`${__dirname}/../injected-scripts/NodeTracker.js`, 'utf8'),
  jsPath: fs.readFileSync(`${__dirname}/../injected-scripts/jsPath.js`, 'utf8'),
  MouseEvents: fs.readFileSync(`${__dirname}/../injected-scripts/MouseEvents.js`, 'utf8'),
  PaintEvents: fs.readFileSync(`${__dirname}/../injected-scripts/PaintEvents.js`, 'utf8'),
  ShadowRoots: fs.readFileSync(`${__dirname}/../injected-scripts/ShadowRoots.js`, 'utf8'),
};

const pageEventsCallbackName = 'onPaintEvent';
export const injectedScript = `(function ulxInjectedScripts(callbackName) {
const exports = {}; // workaround for ts adding an exports variable
${stringifiedTypeSerializerClass};

${pageScripts.NodeTracker};
${pageScripts.jsPath};
${pageScripts.MouseEvents};
${pageScripts.PaintEvents};

window.TypeSerializer = TypeSerializer;
window.ULX = {
  JsPath,
  MouseEvents
};
})('${pageEventsCallbackName}');`.replaceAll(/# sourceMappingURL=.*\.js\.map/g, '');

// Always in the isolated world: it replaces that world's shadowRoot getter, which the page must never see (#40)
export const shadowRootsScript = `(function ulxShadowRoots() {
const exports = {}; // workaround for ts adding an exports variable
${pageScripts.ShadowRoots};
window.ShadowRoots = ShadowRoots;
})();`.replaceAll(/# sourceMappingURL=.*\.js\.map/g, '');

export default class InjectedScripts {
  public static JsPath = `ULX.JsPath`;
  public static MouseEvents = `ULX.MouseEvents`;

  public static install(
    framesManager: FramesManager,
    devtoolsSession: DevtoolsSession,
    onPaintEvent: TNewDocumentCallbackFn,
  ): Promise<any> {
    return Promise.all([
      framesManager.addNewDocumentScript(shadowRootsScript, true, undefined, devtoolsSession),
      framesManager.addNewDocumentScript(
        injectedScript,
        framesManager.page.installJsPathIntoIsolatedContext,
        {
          [pageEventsCallbackName]: onPaintEvent,
        },
        devtoolsSession,
      ),
    ]);
  }
}
