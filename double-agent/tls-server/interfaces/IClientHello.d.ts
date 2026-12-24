import IHello from './IHello';
export default interface IClientHello extends IHello {
    type: 'ClientHello';
    ciphers: string[];
    compressionMethods: string[];
    fields?: IClientHelloFields;
    ja4?: string;
    raw?: string;
}
export interface IClientHelloFields {
    legacyVersion: number;
    sessionIdLength: number;
    ciphers: number[];
    compressionMethods: number[];
    extensions: {
        decimal: number;
        length: number;
    }[];
    hasServerName: boolean;
    supportedGroups: number[];
    ecPointFormats: number[];
    signatureAlgorithms: number[];
    supportedVersions: number[];
    alpn: string[];
    keyShares: {
        group: number;
        length: number;
    }[];
    pskKeyExchangeModes: number[];
    certificateCompression: number[];
    applicationSettings: {
        decimal: number;
        protocols: string[];
    }[];
    encryptedClientHello?: {
        type: number;
        kdf?: number;
        aead?: number;
        configId?: number;
        encLength?: number;
        payloadLength?: number;
    };
}
