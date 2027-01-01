import IResolvedEmulationProfile from '../IResolvedEmulationProfile';
import ITlsSettings from '@stag-org/unblocked-specification/agent/net/ITlsSettings';
export default function configureSessionTls(emulationProfile: Pick<IResolvedEmulationProfile, 'userAgentOption'>, settings: ITlsSettings): void;
