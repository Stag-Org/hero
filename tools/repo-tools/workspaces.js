const Fs = require('fs');
const Path = require('path');
const workspaceFile = 'pnpm-workspace.yaml';
/**
 * The `packages` list of a pnpm-workspace.yaml. Only the block form is read:
 *
 *   packages:
 *     - agent/*
 *     - 'core'
 */
function parsePackages(yaml) {
    const lines = yaml.split(/\r?\n/);
    const start = lines.findIndex(line => /^packages:\s*(#.*)?$/.test(line));
    if (start === -1) {
        if (/^packages:/m.test(yaml)) {
            throw new Error(`${workspaceFile}: write "packages" as a block list ("- glob" on each line)`);
        }
        return [];
    }
    const packages = [];
    for (const line of lines.slice(start + 1)) {
        if (/^\s*(#.*)?$/.test(line))
            continue;
        const item = line.match(/^\s+-\s+(.+?)\s*(#.*)?$/);
        if (!item)
            break;
        packages.push(item[1].replace(/^(['"])(.*)\1$/, '$2'));
    }
    return packages;
}
/**
 * The workspace globs of the project in `dir`: pnpm-workspace.yaml's `packages`, or, for a project
 * without one, package.json's `workspaces`.
 */
function readWorkspaceGlobs(dir) {
    const yamlPath = Path.join(dir, workspaceFile);
    if (Fs.existsSync(yamlPath))
        return parsePackages(Fs.readFileSync(yamlPath, 'utf8'));
    const pkgPath = Path.join(dir, 'package.json');
    if (!Fs.existsSync(pkgPath))
        return [];
    const pkg = JSON.parse(Fs.readFileSync(pkgPath, 'utf8'));
    return (Array.isArray(pkg.workspaces) ? pkg.workspaces : pkg.workspaces?.packages) ?? [];
}
/** Rewrites each entry of the pnpm-workspace.yaml in `dir` with `transform`, if there is one. */
function transformWorkspaceFile(dir, transform) {
    const yamlPath = Path.join(dir, workspaceFile);
    if (!Fs.existsSync(yamlPath))
        return;
    const lines = Fs.readFileSync(yamlPath, 'utf8').split('\n');
    const start = lines.findIndex(line => /^packages:\s*(#.*)?$/.test(line));
    if (start === -1)
        return;
    for (let i = start + 1; i < lines.length; i += 1) {
        if (/^\s*(#.*)?\r?$/.test(lines[i]))
            continue;
        const item = lines[i].match(/^(\s+-\s+)(['"]?)(.+?)\2(\s*(#.*)?\r?)$/);
        if (!item)
            break;
        const [, prefix, quote, glob, rest] = item;
        lines[i] = `${prefix}${quote}${transform(glob)}${quote}${rest}`;
    }
    Fs.writeFileSync(yamlPath, lines.join('\n'));
}
/** Replaces the `packages` list of the pnpm-workspace.yaml in `dir`, if there is one. */
function writeWorkspacePackages(dir, globs) {
    const yamlPath = Path.join(dir, workspaceFile);
    if (!Fs.existsSync(yamlPath))
        return;
    const lines = Fs.readFileSync(yamlPath, 'utf8').split('\n');
    const start = lines.findIndex(line => /^packages:\s*(#.*)?$/.test(line));
    const list = globs.map(glob => `  - ${glob}`);
    if (start === -1) {
        lines.unshift('packages:', ...list, '');
    }
    else {
        let end = start + 1;
        while (end < lines.length && /^\s+-\s+.+$/.test(lines[end]))
            end += 1;
        lines.splice(start + 1, end - start - 1, ...list);
    }
    Fs.writeFileSync(yamlPath, lines.join('\n'));
}
module.exports = {
    workspaceFile,
    parsePackages,
    readWorkspaceGlobs,
    transformWorkspaceFile,
    writeWorkspacePackages,
};
//# sourceMappingURL=workspaces.js.map