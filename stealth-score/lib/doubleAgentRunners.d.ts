import IAssignment from '@double-agent/collect-controller/interfaces/IAssignment';
import { IRunner, IRunnerFactory } from '@double-agent/runner/interfaces/IRunnerFactory';
import type Hero from '@stag-org/hero';
export interface IRunnerErrors {
    errors: string[];
}
export declare class HeroRunnerFactory implements IRunnerFactory, IRunnerErrors {
    private readonly createHero;
    private readonly skipPluginIds;
    readonly errors: string[];
    constructor(createHero: (userAgentSelector: string) => Hero, skipPluginIds: string[]);
    runnerId(): string;
    startFactory(): Promise<void>;
    spawnRunner(assignment: IAssignment): Promise<IRunner>;
    stopFactory(): Promise<void>;
}
/**
 * The control: the same Chrome binary started plainly (see ControlBrowser), one browser per assignment.
 */
export declare class ControlRunnerFactory implements IRunnerFactory, IRunnerErrors {
    private readonly executablePath;
    private readonly extraArgs;
    private readonly skipPluginIds;
    readonly errors: string[];
    constructor(executablePath: string, extraArgs: string[], skipPluginIds: string[]);
    runnerId(): string;
    startFactory(): Promise<void>;
    spawnRunner(): Promise<IRunner>;
    stopFactory(): Promise<void>;
}
