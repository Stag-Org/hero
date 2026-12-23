import Plugin from '@double-agent/collect/lib/Plugin';
/**
 * A browser's time zone and languages should fit where its IP address is. Behind a proxy, a browser that keeps its
 * host's settings shows another place's. Needs a city database (DA_GEOIP_DB); without it the plugin has no pages.
 */
export default class IpLocationPlugin extends Plugin {
    private database;
    initialize(): void;
    private loadScript;
    private save;
}
