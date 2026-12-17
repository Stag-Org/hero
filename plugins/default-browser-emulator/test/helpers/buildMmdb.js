"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = buildMmdb;
const metadataMarker = Buffer.from('ABCDEF4D61784D696E642E636F6D', 'hex');
const dataSectionSeparatorSize = 16;
const recordBytes = 3; // 24 bit records
var DataType;
(function (DataType) {
    DataType[DataType["Utf8String"] = 2] = "Utf8String";
    DataType[DataType["Double"] = 3] = "Double";
    DataType[DataType["Uint16"] = 5] = "Uint16";
    DataType[DataType["Uint32"] = 6] = "Uint32";
    DataType[DataType["Map"] = 7] = "Map";
    DataType[DataType["Uint64"] = 9] = "Uint64";
    DataType[DataType["Array"] = 11] = "Array";
    DataType[DataType["Boolean"] = 14] = "Boolean";
})(DataType || (DataType = {}));
function buildMmdb(networks, options = {}) {
    const ipVersion = options.ipVersion ?? 6;
    const dataChunks = [];
    let dataSize = 0;
    const nodes = [[null, null]];
    for (const network of networks) {
        const encoded = encode(network.record);
        const dataOffset = dataSize;
        dataChunks.push(encoded);
        dataSize += encoded.length;
        const bits = networkBits(network.cidr, ipVersion);
        let nodeIndex = 0;
        for (let i = 0; i < bits.length; i += 1) {
            const bit = bits[i];
            if (i === bits.length - 1) {
                nodes[nodeIndex][bit] = { dataOffset };
                break;
            }
            const next = nodes[nodeIndex][bit];
            if (next && 'node' in next) {
                nodeIndex = next.node;
            }
            else {
                nodes.push([null, null]);
                nodes[nodeIndex][bit] = { node: nodes.length - 1 };
                nodeIndex = nodes.length - 1;
            }
        }
    }
    const nodeCount = nodes.length;
    const tree = Buffer.alloc(nodeCount * recordBytes * 2);
    nodes.forEach((node, index) => {
        node.forEach((record, side) => {
            let value = nodeCount; // "no data for this address"
            if (record && 'node' in record)
                value = record.node;
            else if (record && 'dataOffset' in record) {
                value = nodeCount + dataSectionSeparatorSize + record.dataOffset;
            }
            tree.writeUIntBE(value, (index * 2 + side) * recordBytes, recordBytes);
        });
    });
    const metadata = encode({
        binary_format_major_version: uint(DataType.Uint16, 2),
        binary_format_minor_version: uint(DataType.Uint16, 0),
        build_epoch: uint(DataType.Uint64, Math.floor(Date.now() / 1000)),
        database_type: options.databaseType ?? 'Test-City',
        description: { en: 'Test database built by buildMmdb.ts' },
        ip_version: uint(DataType.Uint16, ipVersion),
        languages: ['en'],
        node_count: uint(DataType.Uint32, nodeCount),
        record_size: uint(DataType.Uint16, recordBytes * 8),
    });
    return Buffer.concat([
        tree,
        Buffer.alloc(dataSectionSeparatorSize),
        ...dataChunks,
        metadataMarker,
        metadata,
    ]);
}
function encode(value) {
    if (Buffer.isBuffer(value))
        return value; // already encoded
    if (typeof value === 'string') {
        const bytes = Buffer.from(value, 'utf8');
        return Buffer.concat([control(DataType.Utf8String, bytes.length), bytes]);
    }
    if (typeof value === 'boolean')
        return control(DataType.Boolean, value ? 1 : 0);
    if (typeof value === 'number') {
        if (Number.isInteger(value) && value >= 0)
            return uint(DataType.Uint32, value);
        const bytes = Buffer.alloc(8);
        bytes.writeDoubleBE(value);
        return Buffer.concat([control(DataType.Double, 8), bytes]);
    }
    if (Array.isArray(value)) {
        return Buffer.concat([control(DataType.Array, value.length), ...value.map(encode)]);
    }
    const entries = Object.entries(value);
    return Buffer.concat([
        control(DataType.Map, entries.length),
        ...entries.flatMap(([key, entry]) => [encode(key), encode(entry)]),
    ]);
}
function uint(type, value) {
    const bytes = [];
    for (let rest = value; rest > 0; rest = Math.floor(rest / 256))
        bytes.unshift(rest % 256);
    return Buffer.concat([control(type, bytes.length), Buffer.from(bytes)]);
}
// The control byte holds the type in its top 3 bits and the payload size in the lower 5. Types
// above 7 put 0 in the type bits and their number minus 7 in the next byte.
function control(type, size) {
    const typeBits = type > 7 ? 0 : type;
    let bytes;
    if (size < 29)
        bytes = [(typeBits << 5) | size];
    else if (size < 285)
        bytes = [(typeBits << 5) | 29, size - 29];
    else
        throw new Error('buildMmdb only supports payloads under 285 bytes');
    if (type > 7)
        bytes.splice(1, 0, type - 7);
    return Buffer.from(bytes);
}
function networkBits(cidr, ipVersion) {
    const [address, prefix] = cidr.split('/');
    const isV4 = address.includes('.');
    let bytes;
    if (isV4) {
        bytes = address.split('.').map(Number);
        // an IPv6 database stores IPv4 addresses in its first 32 bits (::/96)
        if (ipVersion === 6)
            bytes = [...new Array(12).fill(0), ...bytes];
    }
    else {
        if (ipVersion === 4)
            throw new Error('An IPv4 database cannot hold an IPv6 network');
        const [head, tail = ''] = address.split('::');
        const headGroups = head ? head.split(':') : [];
        const tailGroups = tail ? tail.split(':') : [];
        const zeros = new Array(8 - headGroups.length - tailGroups.length).fill('0');
        bytes = [...headGroups, ...zeros, ...tailGroups].flatMap(group => {
            const number = parseInt(group, 16);
            return [number >> 8, number & 0xff];
        });
    }
    const prefixLength = Number(prefix) + (isV4 && ipVersion === 6 ? 96 : 0);
    const bits = [];
    for (let i = 0; i < prefixLength; i += 1) {
        bits.push((bytes[i >> 3] >> (7 - (i & 7))) & 1);
    }
    return bits;
}
//# sourceMappingURL=buildMmdb.js.map