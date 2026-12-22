"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isHostingNetwork = isHostingNetwork;
/**
 * A heuristic for "does this IP belong to a hosting or cloud network rather than a consumer ISP or a
 * mobile carrier". Bot defenses treat such exits as datacenter traffic, so a proxy sold as residential
 * or mobile that exits here is not what it claims to be.
 *
 * GeoLite2 ASN gives an IP's network number and organization but no network type. This list covers
 * the largest hosting providers by number, plus common words in hosting organizations' names. It will
 * miss small hosts. For a stronger answer, give the emulator a resolver that sets `isHostingNetwork`
 * itself, from a commercial IP-type database.
 */
const hostingAsns = new Set([
    // Amazon (AWS)
    16509, 14618, 8987, 7224,
    // Google, Google Cloud
    15169, 396982, 19527,
    // Microsoft (Azure)
    8075, 8068,
    // Oracle Cloud
    31898,
    // DigitalOcean
    14061,
    // Akamai (Linode)
    63949,
    // Vultr (Choopa)
    20473,
    // OVHcloud
    16276,
    // Hetzner
    24940, 213230,
    // Scaleway
    12876,
    // Contabo
    51167,
    // Leaseweb
    60781, 28753, 16265,
    // Alibaba Cloud
    45102, 37963,
    // Tencent Cloud
    132203, 45090,
    // Cloudflare
    13335,
    // M247
    9009,
    // DataCamp (CDN77)
    60068,
    // IONOS
    8560,
    // Hostinger
    47583,
    // GoDaddy
    26496, 398101,
    // QuadraNet
    8100,
    // Psychz
    40676,
    // Zenlayer
    21859,
]);
const hostingOrganizationPattern = /\b(amazon|aws|google cloud|microsoft|azure|digitalocean|linode|akamai|vultr|choopa|ovh|hetzner|scaleway|contabo|leaseweb|alibaba|tencent|huawei cloud|oracle|cloudflare|m247|datacamp|cdn77|ionos|hostinger|godaddy|quadranet|psychz|zenlayer|hosting|host|data ?cent(er|re)|vps|dedicated|colo(cation)?|cloud)\b/i;
function isHostingNetwork(asn, organization) {
    if (asn && hostingAsns.has(asn))
        return true;
    if (organization && hostingOrganizationPattern.test(organization))
        return true;
    return false;
}
//# sourceMappingURL=HostingNetworks.js.map