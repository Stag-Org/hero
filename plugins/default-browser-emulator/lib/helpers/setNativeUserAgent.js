"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = setNativeUserAgent;
exports.recordNativeViewport = recordNativeViewport;
/**
 * Native mode (#45). Headed Chrome needs no user agent override. Headless Chrome reports "HeadlessChrome" in its
 * user agent, so it gets the user agent the same Chrome sends headed on this machine, with this machine's client
 * hints: an override without them empties navigator.userAgentData and the Sec-CH-UA headers. A session with a
 * locale needs the override too, for its Accept-Language header. navigator.platform stays Chrome's own.
 */
async function setNativeUserAgent(emulationProfile, devtools, 
// always set in native mode (the host Chrome's own)
userAgentData) {
    if (!userAgentData)
        throw new Error('Native mode needs the user agent data of the host Chrome');
    const isHeadless = !emulationProfile.browserEngine?.isHeaded;
    if (!isHeadless && !emulationProfile.locale)
        return;
    const userAgentMetadata = {
        brands: userAgentData.brands,
        fullVersion: userAgentData.uaFullVersion,
        fullVersionList: userAgentData.fullVersionList,
        platform: userAgentData.platform,
        platformVersion: userAgentData.platformVersion,
        architecture: userAgentData.architecture,
        bitness: userAgentData.bitness,
        model: userAgentData.model,
        mobile: userAgentData.mobile,
        wow64: userAgentData.wow64,
        formFactors: userAgentData.formFactors,
    };
    await devtools.send('Emulation.setUserAgentOverride', {
        userAgent: emulationProfile.userAgentOption.string,
        acceptLanguage: emulationProfile.locale,
        userAgentMetadata,
    });
}
/**
 * Native mode without a caller's viewport: Chrome's window is left as it is. Its size and place are recorded as
 * the session's viewport, which Hero's records need (eg, each tab's viewport). Nothing is overridden.
 */
async function recordNativeViewport(emulationProfile, page) {
    if (emulationProfile.viewport)
        return;
    const devtools = page.devtoolsSession;
    const [metrics, bounds] = await Promise.all([
        devtools.send('Page.getLayoutMetrics'),
        devtools
            .send('Browser.getWindowForTarget')
            .then(({ windowId }) => devtools.send('Browser.getWindowBounds', { windowId }))
            .then(x => x.bounds)
            .catch(() => null),
    ]);
    const cssViewport = metrics.cssVisualViewport;
    emulationProfile.viewport ??= {
        width: cssViewport.clientWidth,
        height: cssViewport.clientHeight,
        deviceScaleFactor: Math.round((metrics.visualViewport.clientWidth / cssViewport.clientWidth) * 100) / 100 || 1,
        positionX: bounds?.left,
        positionY: bounds?.top,
        windowWidth: bounds?.width,
        windowHeight: bounds?.height,
    };
}
//# sourceMappingURL=setNativeUserAgent.js.map