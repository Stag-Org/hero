import { URL } from 'url';
import type { FiltersEngine, Request as FilterRequest } from '@ghostery/adblocker';
import { ISessionSummary } from '@stag-org/hero-interfaces/ICorePlugin';
import ICorePluginCreateOptions from '@stag-org/hero-interfaces/ICorePluginCreateOptions';
import IBlockAdsOptions from '@stag-org/hero-interfaces/IBlockAdsOptions';
import CorePlugin from '@stag-org/hero-plugin-utils/lib/CorePlugin';
import { parseEnvInt, parseEnvPath } from '@stag-org/commons/lib/envUtils';
import IResourceType from '@stag-org/unblocked-specification/agent/net/IResourceType';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import {
  IInterceptDecision,
  IInterceptRequestDetails,
} from '@stag-org/unblocked-specification/agent/hooks/INetworkHooks';
import { defaultLists, loadEngine, refreshIfStale } from './FilterLists';

const { name: pluginId } = require('../package.json');

type IFilterRequestType = Parameters<typeof FilterRequest.fromRawDetails>[0]['type'];

const unknownCrossSiteUrl = 'https://first-party.invalid/';

const typesBySecFetchDest: Record<string, IFilterRequestType> = {
  iframe: 'sub_frame',
  frame: 'sub_frame',
  'nested-document': 'sub_frame',
  script: 'script',
  worker: 'script',
  sharedworker: 'script',
  serviceworker: 'script',
  style: 'stylesheet',
  xslt: 'stylesheet',
  image: 'image',
  font: 'font',
  audio: 'media',
  video: 'media',
  track: 'media',
  object: 'object',
  embed: 'object',
  empty: 'xmlhttprequest',
  report: 'csp_report',
};

const typesByResourceType: Partial<Record<IResourceType, IFilterRequestType>> = {
  Document: 'sub_frame',
  Stylesheet: 'stylesheet',
  Image: 'image',
  Ico: 'image',
  Media: 'media',
  TextTrack: 'media',
  Font: 'font',
  Script: 'script',
  XHR: 'xmlhttprequest',
  Fetch: 'xmlhttprequest',
  EventSource: 'xmlhttprequest',
  Preflight: 'xmlhttprequest',
  Websocket: 'websocket',
  Ping: 'ping',
  CSPViolationReport: 'csp_report',
};

export default class AdBlockerCorePlugin extends CorePlugin {
  public static override id = pluginId;

  /**
   * Download the lists again when they are older than this many hours (in the background, when a session that
   * blocks ads starts). Defaults to never: Core then makes no request of its own. Env: ULX_AD_BLOCK_REFRESH_HOURS.
   */
  public static refreshHours = parseEnvInt(process.env.ULX_AD_BLOCK_REFRESH_HOURS) ?? 0;

  /** How many requests this session blocked. */
  public blockedCount = 0;
  // The preliminary and final interception checks share this request's URL object.
  private readonly countedRequests = new WeakSet<URL>();

  private readonly engine: FiltersEngine;
  private readonly allow: RegExp[];
  private readonly request: typeof FilterRequest;

  constructor(createOptions: ICorePluginCreateOptions<IBlockAdsOptions>) {
    super(createOptions);
    const options = AdBlockerCorePlugin.getOptions(this.sessionSummary, createOptions.customConfig);
    const lists = options.lists?.length ? options.lists : defaultLists;
    const dataDir =
      createOptions.dataDir ??
      // a non-empty path always parses
      (parseEnvPath(process.env.ULX_DATA_DIR ?? '<TMP>/.ulixee') as string);

    this.engine = loadEngine(dataDir, lists);
    refreshIfStale(dataDir, lists, AdBlockerCorePlugin.refreshHours, error =>
      this.logger.warn('AdBlocker.RefreshListsError', { error }),
    );
    this.allow = (options.allow ?? []).map(x => (typeof x === 'string' ? stringToRegex(x) : x));
    this.request = require('@ghostery/adblocker').Request;
  }

  public shouldInterceptRequest(
    url: URL,
    resourceType?: IResourceType,
    details?: IInterceptRequestDetails,
  ): IInterceptDecision | false {
    // No request yet (eg, while a CONNECT is set up): nothing to match against the first party.
    if (!details?.headers) return false;
    const socket = url.protocol === 'ws:' || url.protocol === 'wss:';
    if (!socket && url.protocol !== 'http:' && url.protocol !== 'https:') return false;

    const headers = details.headers;
    const fetchDest = header(headers, 'sec-fetch-dest');
    const fetchMode = header(headers, 'sec-fetch-mode');
    // never block the page itself
    if (fetchDest === 'document' || (!fetchDest && fetchMode === 'navigate')) return false;
    if (fetchDest === 'empty' && !resourceType && !socket) return false;
    if (!fetchDest && !socket) {
      // Chrome sends no Sec-Fetch-* headers to plain-http origins. Without a type the request could be the page
      // itself, so wait: Hero asks again once the browser has told it the type.
      if (!resourceType) return false;
      // a document without Sec-Fetch-Dest could be the main frame or an iframe: leave both alone
      if (resourceType === 'Document') return false;
    }

    const href = url.href;
    if (this.allow.some(x => (x.global || x.sticky ? new RegExp(x).test(href) : x.test(href))))
      return false;

    const specificType = socket ? 'websocket' : resourceType === 'Ping' ? 'ping' : undefined;
    const type =
      specificType ??
      (fetchDest ? typesBySecFetchDest[fetchDest] : undefined) ??
      (resourceType ? typesByResourceType[resourceType] : undefined) ??
      'other';
    const fetchSite = header(headers, 'sec-fetch-site');
    let sourceUrl =
      details.documentUrl && /^https?:/.test(details.documentUrl)
        ? details.documentUrl
        : firstPartyUrl(headers);
    if (
      !details.documentUrl &&
      fetchSite === 'cross-site' &&
      sourceUrl &&
      URL.canParse(sourceUrl) &&
      new URL(sourceUrl).hostname === url.hostname
    )
      sourceUrl = unknownCrossSiteUrl;
    if (!sourceUrl && (fetchSite === 'same-origin' || fetchSite === 'same-site')) {
      sourceUrl = url.origin;
    }
    // the page is cross-site but hid its address (Referrer-Policy: no-referrer): a third party of an unknown site
    if (!sourceUrl && fetchSite === 'cross-site') sourceUrl = unknownCrossSiteUrl;

    const request = this.request.fromRawDetails({ url: href, sourceUrl: sourceUrl ?? '', type });

    const { match, filter } = this.engine.match(request);
    if (!match) return false;

    if (!this.countedRequests.has(url)) {
      this.countedRequests.add(url);
      this.blockedCount += 1;
    }
    return { blockedBy: filter?.rawLine ?? filter?.toString() ?? pluginId, failRequest: true };
  }

  public static shouldActivate(
    _profile: IEmulationProfile,
    sessionSummary: ISessionSummary,
    customConfig?: IBlockAdsOptions,
  ): boolean {
    return !!customConfig || !!sessionSummary?.options?.blockAds;
  }

  private static getOptions(
    sessionSummary: ISessionSummary,
    customConfig?: IBlockAdsOptions,
  ): IBlockAdsOptions {
    const blockAds = sessionSummary?.options?.blockAds;
    return {
      ...(typeof customConfig === 'object' ? customConfig : {}),
      ...(typeof blockAds === 'object' ? blockAds : {}),
    };
  }
}

function header(
  headers: NonNullable<IInterceptRequestDetails['headers']>,
  name: string,
): string | undefined {
  const value = headers[name];
  if (Array.isArray(value)) return value[0];
  return value ?? undefined;
}

/** The page that made the request, as far as the request shows it. */
function firstPartyUrl(
  headers: NonNullable<IInterceptRequestDetails['headers']>,
): string | undefined {
  for (const name of ['referer', 'origin']) {
    const value = header(headers, name);
    if (value && value !== 'null' && /^https?:/.test(value)) return value;
  }
}

function stringToRegex(str: string): RegExp {
  const escaped = str.replace(/[-[/\]{}()+?.,\\^$|#\s]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(escaped);
}
