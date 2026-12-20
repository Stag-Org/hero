import IRequestContext from '@double-agent/collect/interfaces/IRequestContext';
/**
 * Reads the values a fingerprinting script reads, and the ones detectors compare with each other (screen against
 * window, memory against the heap limit, GPU against the operating system, Intl against the claimed time zone and
 * language). This replaces fingerprintjs2 2.1.4 (last released 2020); the canvas, WebGL and audio readings follow
 * what it did.
 */
export default function fingerprintScript(ctx: IRequestContext): string;
export declare const browserIgnoredAttributes: string[];
export declare const sessionIgnoredAttributes: string[];
