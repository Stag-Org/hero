"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * The website's certificate failed verification. The code is the net error Chrome reports for the same failure.
 */
class CertificateError extends Error {
    constructor(message, code, host) {
        super(message);
        this.code = code;
        this.host = host;
        this.name = 'CertificateError';
    }
    static isVerificationError(goError) {
        return goError.includes('x509:') || goError.includes('tls: failed to verify certificate');
    }
    static fromVerificationError(goError, host) {
        const code = CertificateError.getCode(goError);
        return new CertificateError(`net::${code} The certificate of ${host ?? 'the website'} could not be verified (${goError.trim()}). Set the session option allowInsecureCertificates to accept it.`, code, host);
    }
    static getCode(goError) {
        if (goError.includes('expired or is not yet valid'))
            return 'ERR_CERT_DATE_INVALID';
        if (goError.includes("doesn't contain any IP SANs") ||
            goError.includes('relies on legacy Common Name field') ||
            goError.includes('certificate is valid for') ||
            goError.includes('not valid for any names') ||
            goError.includes('certificate is not valid for')) {
            return 'ERR_CERT_COMMON_NAME_INVALID';
        }
        if (goError.includes('unknown authority') ||
            goError.includes('not trusted') ||
            goError.includes('self-signed') ||
            goError.includes('self signed')) {
            return 'ERR_CERT_AUTHORITY_INVALID';
        }
        return 'ERR_CERT_INVALID';
    }
}
exports.default = CertificateError;
//# sourceMappingURL=CertificateError.js.map