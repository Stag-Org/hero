"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = modifyHeaders;
exports.clientHintHeaderValue = clientHintHeaderValue;
exports.deviceHintHeaderValue = deviceHintHeaderValue;
const utils_1 = require("@stag-org/commons/lib/utils");
function modifyHeaders(emulationProfile, data, userAgentData, resource) {
    const userAgentString = emulationProfile.userAgentOption.string;
    const _locale = emulationProfile.locale;
    const defaultOrder = getResourceHeaderDefaults(emulationProfile, data.headers, resource);
    const headers = resource.requestHeaders;
    // if no default order, at least ensure connection and user-agent
    if (!defaultOrder) {
        const newHeaders = {};
        let hasKeepAlive = false;
        for (const [header, value] of Object.entries(headers)) {
            const lower = toLowerCase(header);
            if (lower === 'connection')
                hasKeepAlive = true;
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
        resource.requestHeaders = newHeaders;
        return true;
    }
    const isXhr = resource.resourceType === 'Fetch' || resource.resourceType === 'XHR';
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
        // Overwrite was here to fix wrong behaviour in chrome headless mode, but this appears to have been
        // fixed for a while, and was actually causing issues. (https://github.com/ulixee/unblocked/issues/57)
        if (lowerName === 'accept-language') {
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
        else if (value && lowerName === 'accept' && isXhr) {
            // allow user to customize accept value on fetch/xhr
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
    // Now go through and add any custom headers
    let index = -1;
    for (const [header, value] of Object.entries(headers)) {
        index += 1;
        const lowerHeader = toLowerCase(header);
        const isAlreadyIncluded = defaultOrder.orderKeys.has(lowerHeader);
        if (isAlreadyIncluded)
            continue;
        // if past the end, reset the index to the last spot
        if (index >= headerList.length)
            index = headerList.length - 1;
        // insert at same index it would have been otherwise (unless past end). Client hints missing
        // from the collected order still need the session's values.
        const clientHint = clientHintHeaderValue(lowerHeader, userAgentData) ??
            deviceHintHeaderValue(lowerHeader, emulationProfile);
        headerList.splice(index, 0, [header, clientHint ?? value]);
    }
    const newHeaders = {};
    for (const entry of headerList)
        newHeaders[entry[0]] = entry[1];
    resource.requestHeaders = newHeaders;
    return true;
}
function getResourceHeaderDefaults(emulationProfile, headerProfiles, resource) {
    const { method, originType, requestHeaders: headers, resourceType, isFromRedirect } = resource;
    let protocol = resource.isServerHttp2 ? 'http2' : 'https';
    if (!resource.isSSL)
        protocol = 'http';
    let profiles = headerProfiles[protocol][resourceType];
    if (!profiles && resourceType === 'Websocket') {
        profiles = headerProfiles[protocol].WebsocketUpgrade;
    }
    if (!profiles)
        return null;
    for (const defaultOrder of profiles) {
        defaultOrder.orderKeys ??= new Set(defaultOrder.order.map(toLowerCase));
    }
    let defaultOrders = profiles.filter(x => x.method === method);
    if (defaultOrders.length > 1) {
        const filtered = defaultOrders.filter(x => x.originTypes.includes(originType));
        if (filtered.length)
            defaultOrders = filtered;
    }
    if (defaultOrders.length > 1) {
        const isRedirect = isFromRedirect ?? false;
        const filtered = defaultOrders.filter(x => (x.isRedirect ?? false) === isRedirect);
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
    return defaultOrders.length ? (0, utils_1.pickRandom)(defaultOrders) : null;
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
const lowerCaseMap = new Map();
function toLowerCase(header) {
    if (!lowerCaseMap.has(header))
        lowerCaseMap.set(header, header.toLowerCase());
    return lowerCaseMap.get(header);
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