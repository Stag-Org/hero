import CertificateError from '../lib/CertificateError';

describe('certificate error codes', () => {
  it.each([
    [
      'tls: failed to verify certificate: x509: certificate signed by unknown authority',
      'ERR_CERT_AUTHORITY_INVALID',
    ],
    ['x509: “localhost” certificate is not trusted', 'ERR_CERT_AUTHORITY_INVALID'],
    [
      'tls: failed to verify certificate: x509: certificate has expired or is not yet valid: current time 2026-12-13T00:00:00Z is after 2020-01-01T00:00:00Z',
      'ERR_CERT_DATE_INVALID',
    ],
    [
      'tls: failed to verify certificate: x509: certificate is valid for a.example, not b.example',
      'ERR_CERT_COMMON_NAME_INVALID',
    ],
    [
      'tls: failed to verify certificate: x509: certificate is not valid for any names, but wanted to match localhost',
      'ERR_CERT_COMMON_NAME_INVALID',
    ],
    [
      "x509: cannot validate certificate for 127.0.0.1 because it doesn't contain any IP SANs",
      'ERR_CERT_COMMON_NAME_INVALID',
    ],
    [
      'x509: certificate relies on legacy Common Name field, use SANs instead',
      'ERR_CERT_COMMON_NAME_INVALID',
    ],
    ['tls: failed to verify certificate: x509: unhandled critical extension', 'ERR_CERT_INVALID'],
  ])('maps "%s" to %s', (goError, code) => {
    expect(CertificateError.isVerificationError(goError)).toBe(true);
    const error = CertificateError.fromVerificationError(goError, 'b.example');
    expect(error.code).toBe(code);
    expect(error.message).toContain(`net::${code}`);
    expect(error.message).toContain('b.example');
  });

  it('does not treat other connection errors as certificate errors', () => {
    expect(
      CertificateError.isVerificationError('dial tcp 127.0.0.1:1: connect: connection refused'),
    ).toBe(false);
  });
});
