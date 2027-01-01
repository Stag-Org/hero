import IMouseResult from '@stag-org/unblocked-specification/agent/interact/IMouseResult';
import { INodeVisibility } from '@stag-org/js-path';
import IWindowOffset from '@stag-org/unblocked-specification/agent/browser/IWindowOffset';
import Frame from './Frame';
export default class MouseListener {
    private readonly frame;
    private readonly nodeId;
    constructor(frame: Frame, nodeId: number);
    register(): Promise<INodeVisibility>;
    didTriggerMouseEvent(): Promise<IMouseResult>;
    static scrollIntoView(frame: Frame, nodeId: number): Promise<boolean>;
    static waitForScrollStop(frame: Frame, timeoutMs?: number): Promise<[scrollX: number, scrollY: number]>;
    static getWindowOffset(frame: Frame): Promise<IWindowOffset>;
}
