import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import ConnectionToHeroCore from '../connections/ConnectionToHeroCore';
import IConnectionToCoreOptions from './IConnectionToCoreOptions';
import CallsiteLocator from '../lib/CallsiteLocator';
import { IProxyAcquireOptions, IProxyProvider } from './IProxyProvider';
export interface IHeroProxyPoolOptions extends Pick<IProxyAcquireOptions, 'tags' | 'stickyKey'> {
    /** A ProxyPool, or any other provider with an `acquire` method. */
    pool: IProxyProvider;
}
export default interface IHeroCreateOptions extends Partial<Omit<ISessionCreateOptions, 'sessionName' | 'dependencyMap' | 'upstreamProxyUrl'>> {
    name?: string;
    connectionToCore?: IConnectionToCoreOptions | ConnectionToHeroCore | string;
    callsiteLocator?: CallsiteLocator;
    /**
     * The proxy for this session: a url, or a proxy pool (optionally with tags and a sticky key) that
     * leases one when the session is created and gets it back when the session closes.
     */
    upstreamProxyUrl?: string | IProxyProvider | IHeroProxyPoolOptions;
}
