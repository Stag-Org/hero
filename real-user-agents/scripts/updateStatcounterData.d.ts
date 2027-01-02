import '@stag-org/commons/lib/SourceMapSupport';
import type { Readable } from 'node:stream';
import { IStatcounterMarketshare } from '../data';
export default function updateStatcounterData(): Promise<void>;
export declare function readMonthlyShares(input: Readable, from: string, to: string): Promise<IStatcounterMarketshare['results']>;
