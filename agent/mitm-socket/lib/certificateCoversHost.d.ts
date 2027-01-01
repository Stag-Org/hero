/**
 * Whether a certificate valid for `names` (its DNS names and IP addresses) is valid for `hostname`.
 * A wildcard name (`*.example.com`) covers exactly one label in its place, as in Chrome.
 */
export default function certificateCoversHost(names: string[] | undefined, hostname: string): boolean;
