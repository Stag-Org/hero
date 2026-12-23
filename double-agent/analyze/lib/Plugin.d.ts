import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
import { IProbeBucketMeta } from './ProbeBucketGenerator';
import ProbeBucket from './ProbeBucket';
import Layer from './Layer';
import BaseCheck, { ICheckMeta, ICheckType } from './checks/BaseCheck';
import Probe from './Probe';
export default abstract class Plugin {
    id: string;
    dir: string;
    summary: string;
    probeBuckets: ProbeBucket[];
    layers: Layer[];
    constructor(pluginDir: string);
    get probes(): Probe[];
    hasProbesFor(userAgentId: string): boolean;
    abstract initialize(profiles: IBaseProfile[]): void;
    runIndividual?(profile: IBaseProfile): IResultFlag[];
    runOverTime?(profile: IBaseProfile, profileCountOverTime: number): IResultFlag[];
    /**
     * Marks which reference profile made each check: several machines can profile one user agent, and a probe only
     * some of them made is optional (see ProbeBucketGenerator).
     */
    protected fromProfile<T extends BaseCheck>(profileIndex: number, checks: T[]): T[];
    protected initializeProbes(meta: IProbeBucketMeta): void;
    protected runProbes(layerKey: string, userAgentId: string, checks: BaseCheck[], profileCountOverTime?: number, options?: IRunProbesOptions): IResultFlag[];
    /**
     * The probes only say what the reference browsers sent, so a check of something they never sent (an extra TLS
     * extension, header or window property) matches no probe and would go unnoticed. This flags each such check:
     * one whose key (eg its path) no probe for this user agent has.
     */
    private flagExtraChecks;
}
export declare const extraCheckName = "Extra";
export interface IRunProbesOptions {
    extraCheckKey?: (check: BaseCheck) => string | undefined;
}
export interface IResultFlag {
    userAgentId: string;
    humanScore: number;
    probeId: string;
    pluginId: string;
    probeBucketId: string;
    checkId: string;
    checkSignature: string;
    invalidCheckSignature: string;
    checkName: string;
    checkType: ICheckType;
    checkMeta: ICheckMeta;
    toCheckArgs: any[];
}
