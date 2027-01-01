import { IVersion } from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
export default function getTcpSettingsForOs(name: string, version: IVersion): {
    ttl: number;
    windowSize: number;
} | null;
