import Core from '@stag-org/hero-core';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';
export default class MirrorContext {
    static createFromSessionDb(sessionId: string, core: Core, headed?: boolean, sessionDbDirectory?: string): Promise<BrowserContext>;
}
