import '../env';
import { ISingleAssignmentOptions } from '../lib/SeleniumRunners';
export declare const baseDomsDir: string;
export declare const features = "headed-selenium";
export default function runBrowserstack(): Promise<void>;
/**
 * Collects a second browser-dom-environment dump with `run` and files it in domDir next to the one
 * from the profile run, as <file>--1.json.gz (a symlink to the profile's) and <file>--2.json.gz.
 */
export declare function saveSecondDomProfile(run: (options: ISingleAssignmentOptions) => Promise<boolean>, userAgentId: string, domDir: string): Promise<boolean>;
