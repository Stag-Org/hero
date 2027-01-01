import IViewport from '@stag-org/unblocked-specification/agent/browser/IViewport';
import Browser from '@stag-org/unblocked-agent/lib/Browser';
import ChromeEngine from '@stag-org/unblocked-agent/lib/ChromeEngine';
import { IBrowserContextHooks, IBrowserHooks } from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import IBrowser from '@stag-org/unblocked-specification/agent/browser/IBrowser';
import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
export declare const defaultBrowserEngine: ChromeEngine;
export declare const defaultHooks: {
    onNewBrowser(b: IBrowser): void;
};
export declare const newPoolOptions: {
    defaultBrowserEngine: ChromeEngine;
};
export declare const browserEngineOptions: ChromeEngine;
export declare function createDefaultBrowser(): Browser;
export declare class PageHooks implements IBrowserHooks, IBrowserContextHooks {
    viewport: IViewport;
    locale: string;
    timezoneId: string;
    userAgentString: string;
    operatingSystemPlatform: string;
    constructor(config?: {
        locale?: string;
        viewport?: IViewport;
        timezoneId?: string;
        userAgent?: string;
        osPlatform?: string;
    });
    onNewPage(page: IPage): Promise<void>;
    onNewBrowser(browser: IBrowser): Promise<void>;
}
