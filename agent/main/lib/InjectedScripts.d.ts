import FramesManager from './FramesManager';
import DevtoolsSession from './DevtoolsSession';
import { TNewDocumentCallbackFn } from '@stag-org/unblocked-specification/agent/browser/IPage';
export declare const injectedScript: string;
export declare const shadowRootsScript: string;
export default class InjectedScripts {
    static JsPath: string;
    static MouseEvents: string;
    static install(framesManager: FramesManager, devtoolsSession: DevtoolsSession, onPaintEvent: TNewDocumentCallbackFn): Promise<any>;
}
