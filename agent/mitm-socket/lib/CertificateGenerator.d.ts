import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import BaseIpcHandler from './BaseIpcHandler';
export interface ICertificateStore {
    get(host: string): {
        key: Buffer;
        pem: Buffer;
    } | null;
    save(certificate: {
        key: Buffer;
        pem: Buffer;
        expireDate: number;
        host: string;
    }): void;
}
export default class CertificateGenerator extends BaseIpcHandler {
    protected logger: IBoundLog;
    private pendingCertsById;
    private privateKey?;
    private waitForInit;
    private hasWaitForInitListeners;
    private store?;
    constructor(options?: {
        debug?: boolean;
        ipcSocketPath?: string;
        storageDir?: string;
        store?: ICertificateStore;
    });
    /** cert and key are null when the generator closes before it can make them */
    getCertificate(host: string): Promise<{
        cert: Buffer | null;
        key: Buffer | null;
    }>;
    close(): void;
    protected generateCerts(host: string): Promise<{
        cert: Buffer;
        expireDate: number;
        key: Buffer;
    } | undefined>;
    protected onMessage(rawMessage: string): void;
    protected beforeExit(): void;
}
