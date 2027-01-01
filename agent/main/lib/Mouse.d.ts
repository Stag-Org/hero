import { IMouseOptions } from '@stag-org/unblocked-specification/agent/interact/IInput';
import IPoint from '@stag-org/unblocked-specification/agent/browser/IPoint';
import DevtoolsSession from './DevtoolsSession';
import { Keyboard } from './Keyboard';
export default class Mouse {
    position: IPoint;
    private devtoolsSession;
    private keyboard;
    private button;
    private readonly waitForInputReady;
    private buttons;
    private pending;
    private enqueue;
    /**
     * @param waitForInputReady resolves once the page accepts input (see Page.waitForInputReady)
     */
    constructor(devtoolsSession: DevtoolsSession, keyboard: Keyboard, waitForInputReady?: () => Promise<void>);
    move(x: number, y: number): Promise<void>;
    down(options?: IMouseOptions): Promise<void>;
    up(options?: IMouseOptions): Promise<void>;
    wheel(options?: {
        deltaX?: number;
        deltaY?: number;
    }): Promise<void>;
}
