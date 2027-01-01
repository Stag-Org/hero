"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isLocalProxyRequest = isLocalProxyRequest;
/**
 * Whether a request to a test's upstream proxy (the `proxy` package) is for this machine. Chrome's own traffic, such
 * as its updates, goes through Hero to the proxy too: forwarded, it would reach the public internet (#119) and its
 * tunnels would outlive the test, since closing the proxy's server leaves them open. Use it in `proxy.authenticate`.
 */
function isLocalProxyRequest(req) {
    const target = req.method === 'CONNECT' ? `http://${req.url}` : (req.url ?? '');
    try {
        const { hostname } = new URL(target);
        return (['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname) ||
            hostname.endsWith('.localhost'));
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=proxyRequests.js.map