import { WebDriver } from 'selenium-webdriver';
import SeleniumRunner from '@stag-org/double-agent-stacks/lib/SeleniumRunner';
import IBrowserstackAgent from '../interfaces/IBrowserstackAgent';
export default class SeleniumRunners {
    protected runners: Set<SeleniumRunner>;
    constructor();
    singleAssignment(agent: IBrowserstackAgent, userAgentId: string, options?: ISingleAssignmentOptions): Promise<boolean>;
    /**
     * Runs one DoubleAgent assignment in a browser that buildDriver opens (on BrowserStack, or on
     * this machine for runLocalSelenium), then downloads the profiles DoubleAgent recorded.
     */
    runAssignment(buildDriver: () => Promise<WebDriver>, browserName: string, browserVersion: string, userAgentId: string, options?: ISingleAssignmentOptions): Promise<boolean>;
}
export interface ISingleAssignmentOptions {
    userId?: string;
    rerunPluginIds?: string[];
    downloadDir?: string;
}
