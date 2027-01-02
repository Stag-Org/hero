export declare function requireAll(inputs: Promise<unknown>[], save?: () => void): Promise<void>;
export declare function chromiumVersions(raw: unknown): string[];
export declare function importConcurrency(raw: string | undefined): number;
export declare function requireTunnel(start: (callback: (error?: Error) => void) => void): Promise<void>;
