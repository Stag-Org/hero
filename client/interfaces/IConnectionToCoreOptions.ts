import ICoreConfigureOptions from '@stag-org/hero-interfaces/ICoreConfigureOptions';

export default interface IConnectionToCoreOptions
  extends Omit<ICoreConfigureOptions, 'maxConcurrentClientCount'> {
  version?: string;
  host?: string | Promise<string>;
  // the secret a Core server requires to connect (see CoreServer in @stag-org/hero-core)
  authToken?: string;
  maxConcurrency?: number;
  instanceTimeoutMillis?: number;
}
