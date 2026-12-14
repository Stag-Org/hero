"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultScreen = void 0;
const defaultWindowFraming = {
    screenGapLeft: 0,
    screenGapTop: 0,
    screenGapRight: 0,
    screenGapBottom: 0,
    frameBorderWidth: 0,
    frameBorderHeight: 0,
};
// the size Chrome is launched with. Each session then sizes its own window.
exports.defaultScreen = {
    width: 1440,
    height: 900,
    scale: 1,
};
// how far a window may sit inside the available screen on each axis. A window that fills the
// available screen exactly is one possible outcome.
const maxWindowInset = 40;
class Viewports {
    /**
     * A window on the given screen, inside the area the taskbar or menu bar leaves free, as a real window
     * is: outerWidth and outerHeight never exceed availWidth and availHeight. The page is the window
     * less the browser's own frame (tabs, toolbar and borders) of the emulated operating system.
     */
    static getDefault(screen, windowFraming, random = Math.random) {
        const framing = { ...defaultWindowFraming, ...windowFraming };
        screen ??= {
            width: exports.defaultScreen.width,
            height: exports.defaultScreen.height,
            devicePixelRatio: exports.defaultScreen.scale,
        };
        const availLeft = framing.screenGapLeft;
        const availTop = screen.menuBarHeight ?? framing.screenGapTop;
        const availWidth = screen.width - availLeft - framing.screenGapRight;
        const availHeight = screen.height - availTop - framing.screenGapBottom;
        const windowWidth = availWidth - randomInt(0, Math.min(maxWindowInset, availWidth / 4), random);
        const windowHeight = availHeight - randomInt(0, Math.min(maxWindowInset, availHeight / 4), random);
        const positionX = availLeft + randomInt(0, availWidth - windowWidth, random);
        const positionY = availTop + randomInt(0, availHeight - windowHeight, random);
        return {
            positionX,
            positionY,
            screenWidth: screen.width,
            screenHeight: screen.height,
            screenAvailLeft: availLeft,
            screenAvailTop: availTop,
            screenAvailWidth: availWidth,
            screenAvailHeight: availHeight,
            windowWidth,
            windowHeight,
            width: windowWidth - framing.frameBorderWidth,
            height: windowHeight - framing.frameBorderHeight,
            deviceScaleFactor: screen.devicePixelRatio,
            colorDepth: screen.colorDepth ?? framing.colorDepth,
            isDefault: true,
        };
    }
    /**
     * A default viewport saved before sessions had a screen per device: the window didn't fit the
     * screen, and every session had the same 1440 by 900 screen.
     */
    static isLegacyDefault(viewport) {
        return !!viewport?.isDefault && viewport.windowWidth === undefined;
    }
}
exports.default = Viewports;
// HELPERS
function randomInt(min, max, random) {
    max = Math.floor(max);
    if (max <= min)
        return min;
    return Math.floor(random() * (max - min + 1) + min);
}
//# sourceMappingURL=Viewports.js.map