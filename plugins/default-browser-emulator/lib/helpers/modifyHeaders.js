"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = modifyHeaders;
exports.clientHintHeaderValue = clientHintHeaderValue;
exports.deviceHintHeaderValue = deviceHintHeaderValue;
const utils_1 = require("@stag-org/commons/lib/utils");
const nativeEmulation_1 = require("./nativeEmulation");
function modifyHeaders(emulationProfile, data, userAgentData, resource) {
    const userAgentString = emulationProfile.userAgentOption.string;
    const _locale = emulationProfile.locale;
    const defaultOrder = getResourceHeaderDefaults(emulationProfile, data.headers, resource);
    const headers = resource.requestHeaders;
    // native mode (#45): Chrome's own values (its user agent and client hints are this machine's), in Chrome's order
    const isNative = (0, nativeEmulation_1.isNativeEmulation)(emulationProfile);
    // if no default order, at least ensure connection and user-agent
    if (!defaultOrder) {
        const newHeaders = {};
        let hasKeepAlive = false;
        for (const [header, value] of Object.entries(headers)) {
            const lower = toLowerCase(header);
            if (lower === 'connection')
                hasKeepAlive = true;
            if (isNative) {
                newHeaders[header] = nativeHeaderValue(lower, value, userAgentData);
                continue;
            }
            if (lower === 'user-agent') {
                newHeaders[header] = userAgentString;
            }
            else {
                newHeaders[header] = value;
            }
            // client hints must match navigator.userAgentData (eg, platform "Windows") and the device
            const clientHint = clientHintHeaderValue(lower, userAgentData) ??
                deviceHintHeaderValue(lower, emulationProfile);
            if (clientHint !== undefined)
                newHeaders[header] = clientHint;
        }
        if (!hasKeepAlive && !resource.isServerHttp2) {
            newHeaders.Connection = 'keep-alive';
        }
        resource.requestHeaders = isNative ? newHeaders : inChromeWireOrder(newHeaders);
        return true;
    }
    const requestLowerHeaders = {};
    for (const [key, value] of Object.entries(resource.requestHeaders)) {
        requestLowerHeaders[toLowerCase(key)] = value;
    }
    // First add headers in the default order
    const headerList = [];
    for (const headerName of defaultOrder.order) {
        const defaults = defaultOrder.defaults[headerName];
        const lowerName = toLowerCase(headerName);
        let value = requestLowerHeaders[lowerName];
        // Only send what Chrome sent: a recorded order can have headers this request doesn't, and adding them shows
        // (#258). Sec-Fetch-User is one: Chrome sends it only within 5 seconds of a click on the page, so not on a
        // reload or a navigation a script starts on its own (#268).
        if (value === undefined && lowerName !== 'connection') {
            continue;
        }
        // Overwrite was here to fix wrong behaviour in chrome headless mode, but this appears to have been
        // fixed for a while, and was actually causing issues. (https://github.com/ulixee/unblocked/issues/57)
        if (isNative) {
            if (value !== undefined)
                value = nativeHeaderValue(lowerName, value, userAgentData);
        }
        else if (lowerName === 'accept-language') {
            // value = `${locale};q=0.9`;
            // if header is an Sec- header, trust Chrome
        }
        else if (deviceHintHeaderValue(lowerName, emulationProfile) !== undefined) {
            // Chrome sends these only to a site that asked for them (Accept-CH)
            if (value !== undefined)
                value = deviceHintHeaderValue(lowerName, emulationProfile);
        }
        else if (lowerName === 'sec-ch-ua' || lowerName === 'sec-ch-ua-platform') {
            // Chrome sends these on every request. They must match navigator.userAgentData (eg, "Windows").
            value = clientHintHeaderValue(lowerName, userAgentData) ?? (0, utils_1.pickRandom)(defaults) ?? value;
        }
        else if (value !== undefined &&
            clientHintHeaderValue(lowerName, userAgentData) !== undefined) {
            // a hint the site asked for: the same value as navigator.userAgentData (Chrome before 139
            // sends an empty Sec-CH-UA-Form-Factors under emulation)
            value = clientHintHeaderValue(lowerName, userAgentData);
        }
        else if (value && lowerName.startsWith('sec-')) {
            // keep given value
        }
        else if ((lowerName === 'accept' && !resource.hasDefaultNavigationAccept) ||
            lowerName === 'accept-encoding') {
            // Content negotiation belongs to the caller, including identity for byte ranges.
        }
        else if (lowerName === 'user-agent') {
            value = userAgentString;
        }
        else if (defaults && !defaults.includes(value)) {
            value = (0, utils_1.pickRandom)(defaults);
        }
        if (value) {
            headerList.push([headerName, value]);
        }
    }
    // Now add the headers the recorded order doesn't have (eg priority, or a page's own headers) where Chrome put
    // them: right before the next header Chrome sent after them, or last if there is none. (The next header, not the
    // previous one: Chrome hands Hero accept-language early, so priority's previous header is accept-encoding.)
    const requestHeaderNames = Object.keys(headers);
    for (let index = 0; index < requestHeaderNames.length; index += 1) {
        const header = requestHeaderNames[index];
        const lowerHeader = toLowerCase(header);
        const isAlreadyIncluded = defaultOrder.orderKeys.has(lowerHeader);
        if (isAlreadyIncluded)
            continue;
        let insertAt = headerList.length;
        for (let next = index + 1; next < requestHeaderNames.length; next += 1) {
            const lowerNext = toLowerCase(requestHeaderNames[next]);
            if (!defaultOrder.orderKeys.has(lowerNext))
                continue;
            const position = headerList.findIndex(x => toLowerCase(x[0]) === lowerNext);
            if (position !== -1) {
                insertAt = position;
                break;
            }
        }
        // Client hints missing from the collected order still need the session's values.
        const clientHint = isNative
            ? nativeHeaderValue(lowerHeader, headers[header], userAgentData)
            : (clientHintHeaderValue(lowerHeader, userAgentData) ??
                deviceHintHeaderValue(lowerHeader, emulationProfile));
        headerList.splice(insertAt, 0, [header, clientHint ?? headers[header]]);
    }
    const newHeaders = {};
    for (const entry of headerList)
        newHeaders[entry[0]] = entry[1];
    resource.requestHeaders = newHeaders;
    return true;
}
/**
 * Chrome's own value. A request Hero makes itself (hero.request) leaves its client hints empty for the emulator to
 * fill in; Chrome never sends an empty one.
 */
function nativeHeaderValue(lowerName, value, userAgentData) {
    if (value !== '')
        return value;
    return clientHintHeaderValue(lowerName, userAgentData) ?? value;
}
function getResourceHeaderDefaults(emulationProfile, headerProfiles, resource) {
    const { method, originType, requestHeaders: headers, resourceType, isFromRedirect } = resource;
    let protocol = resource.isServerHttp2 ? 'http2' : 'https';
    if (!resource.isSSL)
        protocol = 'http';
    if (!resourceType)
        return null;
    let profiles = headerProfiles[protocol][resourceType];
    if (!profiles && resourceType === 'Websocket') {
        profiles = headerProfiles[protocol].WebsocketUpgrade;
    }
    if (!profiles)
        return null;
    // Speculative requests (Sec-Purpose: prefetch, prerender) have no recorded order or values: the recorded Document
    // ones would swap in a navigation's Accept and move headers (#258). Chrome's own are right.
    if (headers['sec-purpose'] !== undefined || headers['Sec-Purpose'] !== undefined)
        return null;
    let defaultOrders = profiles.map(withOrderKeys).filter(x => x.method === method);
    // Chrome leaves the client hints off some requests (downloads, workers' scripts and requests, early hints), and
    // then orders the rest differently (#258). An order recorded with hints doesn't fit those, nor one without hints a
    // request that has them.
    const hasClientHints = headers['sec-ch-ua'] !== undefined || headers['Sec-CH-UA'] !== undefined;
    defaultOrders = defaultOrders.filter(x => x.orderKeys.has('sec-ch-ua') === hasClientHints);
    if (defaultOrders.length > 1) {
        const filtered = defaultOrders.filter(x => !!originType && x.originTypes.includes(originType));
        if (filtered.length)
            defaultOrders = filtered;
    }
    // A recorded isRedirect marks the request that got a redirect response, which isn't known before the request is
    // sent. It looks like any other request, so such an order only stands in when nothing else fits.
    if (defaultOrders.length > 1) {
        const filtered = defaultOrders.filter(x => !x.isRedirect);
        if (filtered.length)
            defaultOrders = filtered;
    }
    // Chrome sets the user-agent client hints again when it follows a redirect, so on the request after a redirect
    // they come after sec-fetch-dest, and before upgrade-insecure-requests otherwise. The request Chrome hands Hero
    // has them first either way (they come with the user-agent override), so only the recorded orders can tell.
    if (defaultOrders.length > 1) {
        const isAfterRedirect = isFromRedirect ?? false;
        const filtered = defaultOrders.filter(x => {
            const hintsAfterFetchDest = hasClientHintsAfterFetchDest(x);
            return hintsAfterFetchDest === undefined || hintsAfterFetchDest === isAfterRedirect;
        });
        if (filtered.length)
            defaultOrders = filtered;
    }
    if (defaultOrders.length > 1 && (headers['sec-fetch-user'] || headers['Sec-Fetch-User'])) {
        const filtered = defaultOrders.filter(x => x.orderKeys.has('sec-fetch-user'));
        if (filtered.length)
            defaultOrders = filtered;
    }
    if (defaultOrders.length > 1) {
        if (headers.Cookie || headers.cookie) {
            const filtered = defaultOrders.filter(x => x.orderKeys.has('cookie'));
            if (filtered.length)
                defaultOrders = filtered;
        }
    }
    return closestToRequestOrder(defaultOrders, Object.keys(headers));
}
/**
 * A request with no recorded order keeps the order Chrome gave it, except where Hero's user-agent override moved
 * headers (#258). Real Chrome sends Accept-Language right after Accept-Encoding, and puts User-Agent right before
 * Accept-Encoding on the requests it starts itself (downloads, speculative navigations, workers' scripts). The
 * override gives Chrome both headers up front, so Chrome hands them to Hero next to each other, early.
 */
function inChromeWireOrder(headers) {
    const entries = Object.entries(headers);
    const lowerNames = () => entries.map(x => toLowerCase(x[0]));
    const move = (name, place, anchor) => {
        const from = lowerNames().indexOf(name);
        if (from === -1 || !lowerNames().includes(anchor))
            return;
        const [entry] = entries.splice(from, 1);
        const to = lowerNames().indexOf(anchor);
        entries.splice(place === 'after' ? to + 1 : to, 0, entry);
    };
    const lowerHeaders = {};
    for (const [name, value] of entries)
        lowerHeaders[toLowerCase(name)] = value;
    const fetchMode = lowerHeaders['sec-fetch-mode'];
    const fetchDest = lowerHeaders['sec-fetch-dest'];
    const isStartedByBrowser = (fetchMode === 'navigate' &&
        (fetchDest === 'empty' || lowerHeaders['sec-purpose'] !== undefined)) ||
        fetchDest === 'worker' ||
        fetchDest === 'sharedworker' ||
        fetchDest === 'serviceworker';
    if (isStartedByBrowser)
        move('user-agent', 'before', 'accept-encoding');
    move('accept-language', 'after', 'accept-encoding');
    const ordered = {};
    for (const [name, value] of entries)
        ordered[name] = value;
    return ordered;
}
/**
 * Of the recorded orders that fit a request, the one that has most of the request's headers (eg
 * sec-fetch-storage-access), then the one that agrees most with the order Chrome gave them, then the one with the
 * fewest headers the request doesn't have, then the first one recorded. Chrome sends one order for a given request:
 * picking among them at random moved headers around between requests.
 */
function closestToRequestOrder(orders, requestHeaderNames) {
    if (orders.length <= 1)
        return orders[0] ?? null;
    const requestOrder = requestHeaderNames.map(toLowerCase);
    const requestKeys = new Set(requestOrder);
    let best = null;
    let bestScore = null;
    for (const order of orders) {
        const recordedOrder = order.order.map(toLowerCase);
        const covered = requestOrder.filter(x => order.orderKeys.has(x)).length;
        const missing = recordedOrder.filter(x => !requestKeys.has(x) && !x.startsWith(':')).length;
        const score = [covered, longestCommonSubsequence(recordedOrder, requestOrder), -missing];
        if (!bestScore || isHigher(score, bestScore)) {
            best = order;
            bestScore = score;
        }
    }
    return best;
}
function isHigher(score, than) {
    for (let i = 0; i < score.length; i += 1) {
        if (score[i] !== than[i])
            return score[i] > than[i];
    }
    return false;
}
// undefined when the order has no user-agent client hints
function hasClientHintsAfterFetchDest(order) {
    const lowerOrder = order.order.map(toLowerCase);
    const hints = lowerOrder.indexOf('sec-ch-ua');
    const fetchDest = lowerOrder.indexOf('sec-fetch-dest');
    if (hints === -1 || fetchDest === -1)
        return undefined;
    return hints > fetchDest;
}
function longestCommonSubsequence(a, b) {
    let previousRow = new Array(b.length + 1).fill(0);
    for (const itemA of a) {
        const row = new Array(b.length + 1).fill(0);
        for (let j = 0; j < b.length; j += 1) {
            row[j + 1] = itemA === b[j] ? previousRow[j] + 1 : Math.max(previousRow[j + 1], row[j]);
        }
        previousRow = row;
    }
    return previousRow[b.length];
}
/**
 * The value of a Sec-CH-UA-* request header for the session's client hints, written the way Chrome writes
 * it. Undefined for other headers. Chrome builds these headers from the same userAgentData (setUserAgent),
 * so this only repairs a request that didn't get them from Chrome.
 */
function clientHintHeaderValue(lowerName, userAgentData) {
    if (!userAgentData)
        return undefined;
    const quote = (value) => `"${value}"`;
    const brandList = (brands) => brands.map(x => `${quote(x.brand)};v=${quote(x.version)}`).join(', ');
    switch (lowerName) {
        case 'sec-ch-ua':
            return brandList(userAgentData.brands);
        case 'sec-ch-ua-full-version-list':
            return brandList(userAgentData.fullVersionList);
        case 'sec-ch-ua-full-version':
            return quote(userAgentData.uaFullVersion);
        case 'sec-ch-ua-platform':
            return quote(userAgentData.platform);
        case 'sec-ch-ua-platform-version':
            return quote(userAgentData.platformVersion);
        case 'sec-ch-ua-arch':
            return quote(userAgentData.architecture);
        case 'sec-ch-ua-bitness':
            return quote(userAgentData.bitness);
        case 'sec-ch-ua-model':
            return quote(userAgentData.model);
        case 'sec-ch-ua-mobile':
            return userAgentData.mobile ? '?1' : '?0';
        case 'sec-ch-ua-wow64':
            return userAgentData.wow64 ? '?1' : '?0';
        case 'sec-ch-ua-form-factors':
            return userAgentData.formFactors.map(quote).join(', ');
        default:
            return undefined;
    }
}
// Nothing is cached: request header names come from pages (fetch and XMLHttpRequest headers), so a cache would keep
// every name a page sends. Lower-casing a name is cheap, and one already in lower case comes back as the same string.
function toLowerCase(header) {
    return header.toLowerCase();
}
// the lower-case header names, computed once per recorded order
function withOrderKeys(order) {
    return Object.assign(order, {
        orderKeys: order.orderKeys ?? new Set(order.order.map(toLowerCase)),
    });
}
/**
 * The value of a device client hint header (memory, pixel ratio, viewport, round trip time) that
 * JavaScript reports for the same device, or undefined for any other header.
 */
function deviceHintHeaderValue(lowerName, emulationProfile) {
    const { deviceProfile, viewport } = emulationProfile;
    let value;
    if (lowerName === 'sec-ch-device-memory' || lowerName === 'device-memory') {
        value = deviceProfile?.deviceMemory;
    }
    else if (lowerName === 'sec-ch-dpr' || lowerName === 'dpr') {
        value = viewport?.deviceScaleFactor;
    }
    else if (lowerName === 'sec-ch-viewport-width' || lowerName === 'viewport-width') {
        value = viewport?.width;
    }
    else if (lowerName === 'sec-ch-viewport-height' || lowerName === 'viewport-height') {
        value = viewport?.height;
    }
    else if (lowerName === 'rtt') {
        value = deviceProfile?.rtt;
    }
    else {
        return undefined;
    }
    return value === undefined || value === null ? undefined : String(value);
}
//# sourceMappingURL=modifyHeaders.js.map