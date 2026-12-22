/**
 * Will load env files with this precedence (.env.defaults, .env.<NODE_ENV>, .env)
 */
export declare function loadEnv(baseDir: string, overwriteSetValues?: boolean): void;
export declare function applyEnvironmentVariables(path: string, env: Record<string, string>): void;
export declare function parseEnvList(envvar: string | undefined): string[];
export declare function parseEnvInt(envvar: string | undefined): number | null;
export declare function parseEnvPath(envvar: string | undefined, relativeTo?: string): string | undefined;
export declare function parseEnvBool(envvar: string | null | undefined): boolean | undefined;
export declare function parseEnvBigint(envvar: string | undefined): bigint | null;
