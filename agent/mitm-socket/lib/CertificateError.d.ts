/**
 * The website's certificate failed verification. The code is the net error Chrome reports for the same failure.
 */
export default class CertificateError extends Error {
    readonly code: 'ERR_CERT_AUTHORITY_INVALID' | 'ERR_CERT_DATE_INVALID' | 'ERR_CERT_COMMON_NAME_INVALID' | 'ERR_CERT_INVALID';
    readonly host?: string;
    name: string;
    constructor(message: string, code: 'ERR_CERT_AUTHORITY_INVALID' | 'ERR_CERT_DATE_INVALID' | 'ERR_CERT_COMMON_NAME_INVALID' | 'ERR_CERT_INVALID', host?: string);
    static isVerificationError(goError: string): boolean;
    static fromVerificationError(goError: string, host?: string): CertificateError;
    private static getCode;
}
