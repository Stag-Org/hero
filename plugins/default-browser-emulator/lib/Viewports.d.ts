import IViewport from '@stag-org/unblocked-specification/agent/browser/IViewport';
import { IDataWindowFraming } from '../interfaces/IBrowserData';
export declare const defaultScreen: {
    width: number;
    height: number;
    scale: number;
};
export interface IScreenSize {
    width: number;
    height: number;
    devicePixelRatio: number;
    colorDepth?: number;
    menuBarHeight?: number;
}
export default class Viewports {
    /**
     * A window on the given screen, inside the area the taskbar or menu bar leaves free, as a real window
     * is: outerWidth and outerHeight never exceed availWidth and availHeight. The page is the window
     * less the browser's own frame (tabs, toolbar and borders) of the emulated operating system.
     */
    static getDefault(screen: IScreenSize | undefined, windowFraming: IDataWindowFraming, random?: () => number): IViewport;
    /**
     * A default viewport saved before sessions had a screen per device: the window didn't fit the
     * screen, and every session had the same 1440 by 900 screen.
     */
    static isLegacyDefault(viewport: IViewport | undefined): boolean;
}
