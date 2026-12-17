import * as extensionNames from '../spec/extensions.json';
import * as cipherNames from '../spec/ciphers.json';
import * as groupNames from '../spec/supportedGroups.json';
import * as pointFormatNames from '../spec/groupPointFormats.json';
import * as signatureSchemeNames from '../spec/signatureSchemes.json';
import IClientHello, { IClientHelloFields } from '../interfaces/IClientHello';
import { isGreaseValue } from './grease';
import getJa4 from './getJa4';

const handshakeTypeClientHello = 1;

export const extensionCodes = {
  serverName: 0,
  supportedGroups: 10,
  ecPointFormats: 11,
  signatureAlgorithms: 13,
  alpn: 16,
  compressCertificate: 27,
  supportedVersions: 43,
  pskKeyExchangeModes: 45,
  keyShare: 51,
  applicationSettingsOld: 17513,
  applicationSettings: 17613,
  encryptedClientHello: 65037,
};

/**
 * Reads a ClientHello handshake message (type 1, 3-byte length, body), as sent by the client, without its TLS record
 * headers. Every name comes from DoubleAgent's own tables in ../spec, so the result doesn't depend on the version of
 * OpenSSL the server runs.
 */
export default function parseClientHello(rawHandshake: Buffer): IClientHello {
  // a copy, because the server name is overwritten in it (see readExtension)
  const handshake = Buffer.from(rawHandshake);
  const reader = new Reader(handshake);
  if (reader.uint8() !== handshakeTypeClientHello) throw new Error('Not a ClientHello');
  const body = new Reader(reader.bytes(reader.uint24()));

  const legacyVersion = body.uint16();
  const random = body.bytes(32).toString('hex');
  const sessionIdLength = body.vector8().length;
  const ciphers = body.vector16().uint16List();
  const compressionMethods = [...body.vector8().buffer];

  const fields: IClientHelloFields = {
    legacyVersion,
    sessionIdLength,
    ciphers,
    compressionMethods,
    extensions: [],
    hasServerName: false,
    supportedGroups: [],
    ecPointFormats: [],
    signatureAlgorithms: [],
    supportedVersions: [],
    alpn: [],
    keyShares: [],
    pskKeyExchangeModes: [],
    certificateCompression: [],
    applicationSettings: [],
  };
  const extensionValues: Record<number, string[]> = {};

  const extensions = body.remaining ? body.vector16() : new Reader(Buffer.alloc(0));
  while (extensions.remaining) {
    const type = extensions.uint16();
    const data = extensions.vector16();
    fields.extensions.push({ decimal: type, length: data.length });
    extensionValues[type] = readExtension(type, data, fields);
  }

  const clientHello: IClientHello = {
    type: 'ClientHello',
    version: `0x${legacyVersion.toString(16)} (${versionName(legacyVersion)})`,
    random: { unixTime: `0x${random.slice(0, 8)}`, randomBytes: random.slice(8) },
    sessionId: sessionIdLength ? `${sessionIdLength} bytes` : 'empty',
    ciphers: ciphers.map(cipher => {
      const hex = cipher.toString(16).padStart(4, '0').toUpperCase();
      return `{0x${hex.slice(0, 2)}, 0x${hex.slice(2)}} ${cipherName(cipher)}`;
    }),
    compressionMethods: compressionMethods.map(method =>
      method === 0 ? 'No Compression (0x00)' : `UNKNOWN (0x${hex2(method)})`,
    ),
    extensions: fields.extensions.map(({ decimal }) => ({
      type: extensionName(decimal),
      decimal,
      values: extensionValues[decimal] ?? [],
    })),
    fields,
    ja4: getJa4(fields),
    raw: handshake.toString('hex'),
  };
  return clientHello;
}

function readExtension(type: number, data: Reader, fields: IClientHelloFields): string[] {
  switch (type) {
    case extensionCodes.serverName: {
      // The host name isn't a fingerprint, and profiles are public: it's replaced with asterisks of the same length
      // in the saved bytes.
      fields.hasServerName = data.length > 0;
      const names = data.vector16();
      while (names.remaining >= 3) {
        names.uint8();
        names.vector16().buffer.fill('*');
      }
      return [];
    }
    case extensionCodes.supportedGroups:
      fields.supportedGroups = data.vector16().uint16List();
      return fields.supportedGroups.map(x => `${groupName(x)} (${x})`);
    case extensionCodes.ecPointFormats:
      fields.ecPointFormats = [...data.vector8().buffer];
      return fields.ecPointFormats.map(x => `${pointFormatName(x)} (${x})`);
    case extensionCodes.signatureAlgorithms:
      fields.signatureAlgorithms = data.vector16().uint16List();
      return fields.signatureAlgorithms.map(
        x => `${signatureSchemeName(x)} (0x${x.toString(16).padStart(4, '0')})`,
      );
    case extensionCodes.alpn:
      fields.alpn = readProtocolList(data.vector16());
      return fields.alpn;
    case extensionCodes.compressCertificate:
      fields.certificateCompression = data.vector8().uint16List();
      return fields.certificateCompression.map(String);
    case extensionCodes.supportedVersions:
      fields.supportedVersions = data.vector8().uint16List();
      return fields.supportedVersions.map(x => `${versionName(x)} (${x})`);
    case extensionCodes.pskKeyExchangeModes:
      fields.pskKeyExchangeModes = [...data.vector8().buffer];
      return fields.pskKeyExchangeModes.map(String);
    case extensionCodes.keyShare: {
      const shares = data.vector16();
      while (shares.remaining) {
        const group = shares.uint16();
        const length = shares.vector16().length;
        fields.keyShares.push({ group, length });
      }
      return fields.keyShares.map(x => `${groupName(x.group)} (${x.group}): ${x.length} bytes`);
    }
    case extensionCodes.applicationSettings:
    case extensionCodes.applicationSettingsOld: {
      const protocols = readProtocolList(data.vector16());
      fields.applicationSettings.push({ decimal: type, protocols });
      return protocols;
    }
    case extensionCodes.encryptedClientHello: {
      const echType = data.uint8();
      // 0 = outer ClientHello: what a client sends to a server it has no ECH config for (Chrome's "GREASE ECH")
      if (echType === 0) {
        const kdf = data.uint16();
        const aead = data.uint16();
        const configId = data.uint8();
        const encLength = data.vector16().length;
        const payloadLength = data.vector16().length;
        fields.encryptedClientHello = {
          type: echType,
          kdf,
          aead,
          configId,
          encLength,
          payloadLength,
        };
        return [`kdf=${kdf} aead=${aead} enc=${encLength} bytes payload=${payloadLength} bytes`];
      }
      fields.encryptedClientHello = { type: echType };
      return [`type=${echType}`];
    }
    default:
      return [];
  }
}

function readProtocolList(list: Reader): string[] {
  const protocols: string[] = [];
  while (list.remaining) protocols.push(list.vector8().buffer.toString('latin1'));
  return protocols;
}

function hex2(value: number): string {
  return value.toString(16).padStart(2, '0');
}

export function versionName(version: number): string {
  if (isGreaseValue(version)) return 'GREASE';
  const names = {
    0x0300: 'SSL 3.0',
    0x0301: 'TLS 1.0',
    0x0302: 'TLS 1.1',
    0x0303: 'TLS 1.2',
    0x0304: 'TLS 1.3',
  };
  return names[version] ?? 'UNKNOWN';
}

function lookup(table: Record<string, string>, value: number): string {
  if (isGreaseValue(value)) return 'GREASE';
  return table[`0x${value.toString(16).padStart(4, '0')}`] ?? 'UNKNOWN';
}

export function cipherName(value: number): string {
  return lookup(cipherNames as Record<string, string>, value);
}

export function groupName(value: number): string {
  return lookup(groupNames as Record<string, string>, value);
}

export function signatureSchemeName(value: number): string {
  return lookup(signatureSchemeNames as Record<string, string>, value);
}

export function pointFormatName(value: number): string {
  return lookup(pointFormatNames as Record<string, string>, value);
}

export function extensionName(value: number): string {
  if (isGreaseValue(value)) return 'GREASE';
  return (extensionNames as Record<string, string>)[String(value)] ?? 'UNKNOWN';
}

class Reader {
  public readonly buffer: Buffer;
  private offset = 0;

  constructor(buffer: Buffer) {
    this.buffer = buffer;
  }

  public get length(): number {
    return this.buffer.length;
  }

  public get remaining(): number {
    return this.buffer.length - this.offset;
  }

  public uint8(): number {
    this.need(1);
    return this.buffer.readUInt8(this.offset++); // eslint-disable-line no-plusplus
  }

  public uint16(): number {
    this.need(2);
    const value = this.buffer.readUInt16BE(this.offset);
    this.offset += 2;
    return value;
  }

  public uint24(): number {
    this.need(3);
    const value = this.buffer.readUIntBE(this.offset, 3);
    this.offset += 3;
    return value;
  }

  public bytes(length: number): Buffer {
    this.need(length);
    const value = this.buffer.subarray(this.offset, this.offset + length);
    this.offset += length;
    return value;
  }

  public vector8(): Reader {
    return new Reader(this.bytes(this.uint8()));
  }

  public vector16(): Reader {
    return new Reader(this.bytes(this.uint16()));
  }

  public uint16List(): number[] {
    const list: number[] = [];
    while (this.remaining >= 2) list.push(this.uint16());
    return list;
  }

  private need(length: number): void {
    if (this.remaining < length) throw new Error('ClientHello is truncated');
  }
}
