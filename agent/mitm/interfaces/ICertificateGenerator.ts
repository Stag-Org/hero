import { ICertificateStore } from '@stag-org/unblocked-agent-mitm-socket/lib/CertificateGenerator';

export default interface ICertificateGenerator {
  // cert and key are null when the generator closed before it could make them
  getCertificate(host: string): Promise<{ cert: Buffer | null; key: Buffer | null }>;
  close(): void;
}
export { ICertificateStore };
