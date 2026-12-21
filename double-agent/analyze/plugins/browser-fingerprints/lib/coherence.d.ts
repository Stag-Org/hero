import IFingerprintProfile from '@double-agent/collect-browser-fingerprints/interfaces/IProfile';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
/**
 * Values that must agree with each other, as detectors check them (CreepJS, BotD): screen against window, memory
 * against the JavaScript heap limit, the GPU against the operating system, Intl against the time zone and
 * language. Each check is true on a real browser, so a reference profile turns it into a probe that expects true.
 * A check is made only when the profile has the values it needs (references collected before a value was read
 * don't have it), so the analyzer can't flag a check the references can't make.
 */
export default function createCoherenceChecks(profile: IFingerprintProfile): BaseCheck[];
export declare function osOfUserAgentId(userAgentId: string): 'mac' | 'windows' | 'linux' | 'other';
/**
 * Chrome draws WebGL with ANGLE, which uses Metal on macOS and Direct3D on Windows. SwiftShader (software) is
 * what Chrome uses with no GPU; Chrome has needed a flag for it since version 137, so no ordinary user has it.
 */
export declare function rendererMatchesOs(renderer: string, os: string): boolean;
export declare function offsetOfTimeZone(timeZone: string, at: number): number | undefined;
