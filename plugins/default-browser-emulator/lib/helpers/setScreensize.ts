import IDevtoolsSession, {
  Protocol,
} from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IViewport from '@stag-org/unblocked-specification/agent/browser/IViewport';
import IResolvedEmulationProfile from '../IResolvedEmulationProfile';

export default async function setScreensize(
  emulationProfile: IResolvedEmulationProfile,
  page: IPage,
  devtools: IDevtoolsSession,
): Promise<void> {
  const { viewport } = emulationProfile;
  if (!viewport) return;

  const promises: Promise<any>[] = [
    devtools.send('Emulation.setDeviceMetricsOverride', {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: viewport.deviceScaleFactor ?? 0,
      mobile: false,
      positionX: viewport.positionX,
      positionY: viewport.positionY,
      screenWidth: viewport.screenWidth,
      screenHeight: viewport.screenHeight,
    }),
  ];

  // window.outerWidth and outerHeight are the size of the browser window, headless or not
  const windowWidth =
    viewport.windowWidth ?? (emulationProfile.browserEngine.isHeaded ? viewport.screenWidth : null);
  const windowHeight =
    viewport.windowHeight ??
    (emulationProfile.browserEngine.isHeaded ? viewport.screenHeight : null);
  if (windowWidth || windowHeight) {
    const bounds: Protocol.Browser.Bounds = {
      ...(windowWidth ? { width: windowWidth } : {}),
      ...(windowHeight ? { height: windowHeight } : {}),
      windowState: 'normal',
    };
    const position = realWindowPosition(viewport);
    if (position) Object.assign(bounds, position);
    promises.push(
      page.devtoolsSession.send('Browser.getWindowForTarget').then(({ windowId }) => {
        return devtools.send('Browser.setWindowBounds', { windowId, bounds });
      }),
    );
  }

  if (viewport.width === 0 || viewport.height === 0) {
    promises.push(
      devtools.send('Page.getLayoutMetrics').then(x => {
        const visualViewport: Protocol.Page.VisualViewport =
          x.cssVisualViewport ?? x.visualViewport;
        viewport.height = visualViewport.clientHeight;
        viewport.width = visualViewport.clientWidth;
        // VisualViewport.scale is the pinch zoom. Preserve the device scale from the profile.
        return viewport;
      }),
    );
  }
  await Promise.all(promises);
}

/**
 * Where Chrome draws the page inside its own window: below its tab strip and toolbar, with no side frame. Measured on
 * Chrome 158 headless, and headed on a virtual display (Xvfb, no window manager), for any window size.
 */
export const chromeContentInset = { left: 0, top: 87 };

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
export function realWindowPosition(
  viewport: Pick<
    IViewport,
    'positionX' | 'positionY' | 'windowWidth' | 'windowHeight' | 'width' | 'height'
  >,
  platform: string = process.platform,
): { left: number; top: number } | null {
  if (platform !== 'linux') return null;
  const { positionX, positionY, windowWidth, windowHeight, width, height } = viewport;
  if (positionX === undefined || positionY === undefined || !windowWidth || !windowHeight) {
    return null;
  }
  const sideFrame = Math.floor((windowWidth - width) / 2);
  const contentLeft = positionX + sideFrame;
  const contentTop = positionY + (windowHeight - height) - sideFrame;
  return {
    left: contentLeft - chromeContentInset.left,
    top: contentTop - chromeContentInset.top,
  };
}
