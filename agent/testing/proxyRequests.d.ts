import { IncomingMessage } from 'http';
/**
 * Whether a request to a test's upstream proxy (the `proxy` package) is for this machine. Chrome's own traffic, such
 * as its updates, goes through Hero to the proxy too: forwarded, it would reach the public internet (#119) and its
 * tunnels would outlive the test, since closing the proxy's server leaves them open. Use it in `proxy.authenticate`.
 */
export declare function isLocalProxyRequest(req: IncomingMessage): boolean;
