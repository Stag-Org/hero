import IClientHello from '../interfaces/IClientHello';
export declare const extensionCodes: {
    serverName: number;
    supportedGroups: number;
    ecPointFormats: number;
    signatureAlgorithms: number;
    alpn: number;
    compressCertificate: number;
    supportedVersions: number;
    pskKeyExchangeModes: number;
    keyShare: number;
    applicationSettingsOld: number;
    applicationSettings: number;
    encryptedClientHello: number;
};
/**
 * Reads a ClientHello handshake message (type 1, 3-byte length, body), as sent by the client, without its TLS record
 * headers. Every name comes from DoubleAgent's own tables in ../spec, so the result doesn't depend on the version of
 * OpenSSL the server runs.
 */
export default function parseClientHello(rawHandshake: Buffer): IClientHello;
export declare function versionName(version: number): string;
export declare function cipherName(value: number): string;
export declare function groupName(value: number): string;
export declare function signatureSchemeName(value: number): string;
export declare function pointFormatName(value: number): string;
export declare function extensionName(value: number): string;
