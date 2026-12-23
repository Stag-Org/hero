"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = replaceDirWhenValid;
exports.assertJsonFilesParse = assertJsonFilesParse;
const Fs = require("fs");
const Path = require("path");
/**
 * Regenerates a data folder without ever leaving it half written. `generate` writes into a copy of the folder (a
 * sibling named .<name>-staging), `validate` checks the copy, and only then does the copy replace the folder. If
 * either throws, the folder is left as it was and the error is rethrown.
 *
 * The folder can be a git submodule: its .git is not copied, and moves to the new folder.
 *
 * A copy of browser-emulator-builder/lib/replaceDirWhenValid.ts: DoubleAgent builds on its own.
 */
async function replaceDirWhenValid(dir, generate, validate) {
    const stagingDir = Path.join(Path.dirname(dir), `.${Path.basename(dir)}-staging`);
    const previousDir = Path.join(Path.dirname(dir), `.${Path.basename(dir)}-previous`);
    const gitPath = Path.join(dir, '.git');
    Fs.rmSync(stagingDir, { recursive: true, force: true });
    try {
        if (Fs.existsSync(dir)) {
            Fs.cpSync(dir, stagingDir, { recursive: true, filter: source => source !== gitPath });
        }
        else {
            Fs.mkdirSync(stagingDir, { recursive: true });
        }
        await generate(stagingDir);
        await validate(stagingDir);
    }
    catch (error) {
        Fs.rmSync(stagingDir, { recursive: true, force: true });
        throw error;
    }
    Fs.rmSync(previousDir, { recursive: true, force: true });
    const hasGit = Fs.existsSync(gitPath);
    if (hasGit)
        Fs.renameSync(gitPath, Path.join(stagingDir, '.git'));
    try {
        if (Fs.existsSync(dir))
            Fs.renameSync(dir, previousDir);
        Fs.renameSync(stagingDir, dir);
    }
    catch (error) {
        if (!Fs.existsSync(dir) && Fs.existsSync(previousDir))
            Fs.renameSync(previousDir, dir);
        if (hasGit)
            Fs.renameSync(Path.join(stagingDir, '.git'), gitPath);
        Fs.rmSync(stagingDir, { recursive: true, force: true });
        throw error;
    }
    Fs.rmSync(previousDir, { recursive: true, force: true });
}
/**
 * Throws unless every .json file under dir (apart from .git) has content and parses.
 */
function assertJsonFilesParse(dir) {
    for (const entry of Fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '.git')
            continue;
        const path = Path.join(dir, entry.name);
        if (entry.isDirectory()) {
            assertJsonFilesParse(path);
        }
        else if (entry.name.endsWith('.json')) {
            const text = Fs.readFileSync(path, 'utf8');
            if (!text.trim())
                throw new Error(`${path} is empty`);
            try {
                JSON.parse(text);
            }
            catch (error) {
                throw new Error(`${path} is not valid JSON: ${error.message}`);
            }
        }
    }
}
//# sourceMappingURL=replaceDirWhenValid.js.map