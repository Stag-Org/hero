import IHello from './IHello';

export default interface IClientHello extends IHello {
  type: 'ClientHello';
  ciphers: string[];
  compressionMethods: string[];
  // Profiles collected since DoubleAgent reads the raw ClientHello bytes (before that, it parsed OpenSSL's trace):
  // the values as numbers, and the JA4 fingerprint.
  fields?: IClientHelloFields;
  ja4?: string;
  // the ClientHello handshake message as hex, with the server name's letters replaced by asterisks
  raw?: string;
}

export interface IClientHelloFields {
  legacyVersion: number;
  sessionIdLength: number;
  ciphers: number[];
  compressionMethods: number[];
  // in the order sent, with each one's length in bytes
  extensions: { decimal: number; length: number }[];
  hasServerName: boolean;
  supportedGroups: number[];
  ecPointFormats: number[];
  signatureAlgorithms: number[];
  supportedVersions: number[];
  alpn: string[];
  // the group of each key share, and the length of its key (X25519MLKEM768 sends 1216 bytes)
  keyShares: { group: number; length: number }[];
  pskKeyExchangeModes: number[];
  certificateCompression: number[];
  // ALPS: the protocols the client has application settings for, per code point (17513 is the old one)
  applicationSettings: { decimal: number; protocols: string[] }[];
  // the outer ECH extension. Chrome sends one with a random ("GREASE") payload to servers without an ECH config.
  encryptedClientHello?: {
    type: number;
    kdf?: number;
    aead?: number;
    configId?: number;
    encLength?: number;
    payloadLength?: number;
  };
}
