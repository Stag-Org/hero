import ITlsClienthelloProfile from '@double-agent/collect-tls-clienthello/interfaces/IProfile';
import IClientHello, { IClientHelloFields } from '@double-agent/tls-server/interfaces/IClientHello';
export declare const extensionTypes: Set<string>;
export declare const usedExtensionTypes: Set<string>;
/**
 * Checks of a ClientHello. Values are compared as numbers and named from DoubleAgent's own tables, so profiles read
 * from the raw ClientHello bytes compare the same as older ones, which were parsed from OpenSSL's trace (see
 * getClientHelloFields). Checks of what only the raw bytes show (JA4, key shares, ALPS, ECH, certificate compression)
 * are made only for profiles that have them.
 */
export default class CheckGenerator {
    readonly checks: any[];
    private readonly userAgentId;
    private readonly fields;
    private readonly isFromRawBytes;
    private readonly clientHello;
    private readonly connections;
    private hasGrease;
    constructor(profile: ITlsClienthelloProfile);
    private createVersionCheck;
    private createCipherChecks;
    private createExtensionChecks;
    private createExtensionShuffleCheck;
    private createListChecks;
    private createAlpnChecks;
    private createGreaseCheck;
    private createJa4Check;
    private createExtensionContentChecks;
    private isGreased;
}
/**
 * A ClientHello's values as numbers. Profiles read from the raw bytes have them; older ones, parsed from OpenSSL's
 * trace, have only OpenSSL's text, such as "{0x13, 0x01} TLS_AES_128_GCM_SHA256" or "secp256r1 (P-256) (23)", which
 * carries the number too.
 */
export declare function getClientHelloFields(clientHello: IClientHello): IClientHelloFields;
