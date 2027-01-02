import ICoreConfigureOptions from '@stag-org/hero-interfaces/ICoreConfigureOptions';
export default interface IConnectionToCoreOptions extends Omit<ICoreConfigureOptions, 'maxConcurrentClientCount'> {
    version?: string;
    host?: string | Promise<string>;
    authToken?: string;
    /** Maximum incoming WebSocket message in bytes, including serialization overhead. Defaults to 100 MiB. */
    maxResponseBytes?: number;
    maxConcurrency?: number;
    instanceTimeoutMillis?: number;
}
