/**
 * Stable codes for failures caused by a session's upstream proxy. They survive the trip from Core to
 * a client (an error's name and extra fields are serialized), so a client can tell a dead or
 * refusing proxy apart from an error page served by a website.
 */
export enum UpstreamProxyErrorCode {
  /** The proxy could not be reached, refused the connection or rejected the CONNECT/SOCKS request. */
  Connect = 'ERR_UPSTREAM_PROXY_CONNECT',
  /** The proxy's exit IP failed the session's exit check (see `upstreamProxyExitCheck`). */
  Exit = 'ERR_UPSTREAM_PROXY_EXIT',
}

export type IUpstreamProxyExitFailureReason =
  | 'country-mismatch'
  | 'hosting-network'
  | 'lookup-failed'
  // the proxy exits from the host's own public IP (with upstreamProxyIpMask)
  | 'host-ip';

export interface IUpstreamProxyConnectError extends Error {
  code: UpstreamProxyErrorCode.Connect;
  /** Status the proxy answered a CONNECT request with, for http(s) proxies that answered at all. */
  proxyStatusCode?: number;
}

export interface IUpstreamProxyExitError extends Error {
  code: UpstreamProxyErrorCode.Exit;
  reason: IUpstreamProxyExitFailureReason;
  exitIp?: string;
  exitCountryCode?: string;
  exitAsn?: number;
  exitAsOrganization?: string;
}

export function isUpstreamProxyConnectError(error: unknown): error is IUpstreamProxyConnectError {
  return (error as any)?.code === UpstreamProxyErrorCode.Connect;
}

export function isUpstreamProxyExitError(error: unknown): error is IUpstreamProxyExitError {
  return (error as any)?.code === UpstreamProxyErrorCode.Exit;
}
