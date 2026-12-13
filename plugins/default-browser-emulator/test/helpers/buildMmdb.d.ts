/**
 * Builds a small MaxMind DB (.mmdb, format version 2) in memory, so tests can read a real database
 * file without a third-party database being stored in this repository.
 *
 * Format: https://maxmind.github.io/MaxMind-DB/
 */
export interface IMmdbNetwork {
    cidr: string;
    record: any;
}
export default function buildMmdb(networks: IMmdbNetwork[], options?: {
    ipVersion?: 4 | 6;
    databaseType?: string;
}): Buffer;
