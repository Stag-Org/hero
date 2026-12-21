import { IDetector, IPatch } from './detectors';
/**
 * Serves one detector on its own port, so that each detector sits at the root of its own origin (the
 * rebrowser storage-partitioning frames use absolute paths). The port answers on 127.0.0.1 and on localhost, the
 * two sites that test needs.
 *
 * Every vendored file is served as committed, except for the patches its detector lists. A patch whose text is
 * not found fails the request, so a detector update can't silently drop one.
 *
 * Pages report their own results: the harness script added to each entry page POSTs them to /__harness/results.
 * Reading results this way adds no CDP traffic that could itself be detected.
 */
export default class DetectorServer {
    readonly detector: IDetector;
    private readonly stubs;
    port: number;
    private readonly servers;
    private readonly pending;
    private readonly received;
    constructor(detector: IDetector, stubs: {
        chromeStableVersion: string;
    });
    get origin(): string;
    entryUrl(runId: string): string;
    start(): Promise<void>;
    waitForResult<T = any>(runId: string, timeoutMs: number): Promise<T>;
    close(): Promise<void>;
    private listen;
    private handle;
    private serveFile;
    private receiveResult;
    private exists;
    private send;
}
export declare function applyPatches(file: string, source: string, patches: IPatch[]): string;
