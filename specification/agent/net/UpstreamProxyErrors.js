"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UpstreamProxyErrorCode = void 0;
exports.isUpstreamProxyConnectError = isUpstreamProxyConnectError;
exports.isUpstreamProxyExitError = isUpstreamProxyExitError;
/**
 * Stable codes for failures caused by a session's upstream proxy. They survive the trip from Core to
 * a client (an error's name and extra fields are serialized), so a client can tell a dead or
 * refusing proxy apart from an error page served by a website.
 */
var UpstreamProxyErrorCode;
(function (UpstreamProxyErrorCode) {
    /** The proxy could not be reached, refused the connection or rejected the CONNECT/SOCKS request. */
    UpstreamProxyErrorCode["Connect"] = "ERR_UPSTREAM_PROXY_CONNECT";
    /** The proxy's exit IP failed the session's exit check (see `upstreamProxyExitCheck`). */
    UpstreamProxyErrorCode["Exit"] = "ERR_UPSTREAM_PROXY_EXIT";
})(UpstreamProxyErrorCode || (exports.UpstreamProxyErrorCode = UpstreamProxyErrorCode = {}));
function isUpstreamProxyConnectError(error) {
    return error?.code === UpstreamProxyErrorCode.Connect;
}
function isUpstreamProxyExitError(error) {
    return error?.code === UpstreamProxyErrorCode.Exit;
}
//# sourceMappingURL=UpstreamProxyErrors.js.map