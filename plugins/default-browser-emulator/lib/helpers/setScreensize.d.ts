import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IViewport from '@stag-org/unblocked-specification/agent/browser/IViewport';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
export default function setScreensize(emulationProfile: IEmulationProfile, page: IPage, devtools: IDevtoolsSession): Promise<void>;
/**
 * Where Chrome draws the page inside its own window: below its tab strip and toolbar, with no side frame. Measured on
 * Chrome 158 headless, and headed on a virtual display (Xvfb, no window manager), for any window size.
 */
export declare const chromeContentInset: {
    left: number;
    top: number;
};
/**
 * Where to put Chrome's real window so that mouse events report the emulated window's screen coordinates (#107).
 *
 * window.screenX and screenY come from Emulation.setDeviceMetricsOverride (positionX, positionY), but an input event's
 * screenX and screenY are its clientX and clientY plus where the page's content area really is on the screen. On a
 * real Chrome that is the window's position plus its frame: on Windows a side frame of (outerWidth - innerWidth) / 2,
 * also at the bottom, on macOS none. So the content area starts at screenX + side frame and at
 * screenY + (outerHeight - innerHeight) - side frame.
 *
 * Only on Linux, headless or headed (Hero's virtual display), where Chrome puts the content area at a fixed inset from
 * the window's bounds (measured on Chrome 158). Headless Chrome on Windows adds the system's invisible window border
 * too, and a headed window on a Windows or macOS desktop is the user's: those keep their place.
 */
export declare function realWindowPosition(viewport: Pick<IViewport, 'positionX' | 'positionY' | 'windowWidth' | 'windowHeight' | 'width' | 'height'>, platform?: string): {
    left: number;
    top: number;
} | null;
