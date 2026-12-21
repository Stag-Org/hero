/**
 * Regenerates a data folder without ever leaving it half written. `generate` writes into a copy of the folder (a
 * sibling named .<name>-staging), `validate` checks the copy, and only then does the copy replace the folder. If
 * either throws, the folder is left as it was and the error is rethrown.
 *
 * The folder can be a git submodule: its .git is not copied, and moves to the new folder.
 *
 * A copy of browser-emulator-builder/lib/replaceDirWhenValid.ts: DoubleAgent builds on its own.
 */
export default function replaceDirWhenValid(dir: string, generate: (stagingDir: string) => void | Promise<void>, validate: (stagingDir: string) => void | Promise<void>): Promise<void>;
/**
 * Throws unless every .json file under dir (apart from .git) has content and parses.
 */
export declare function assertJsonFilesParse(dir: string): void;
