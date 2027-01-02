"use strict";
// Usage: node updateSeccompProfile.js /path/to/reviewed-docker-profile.json
// The destination is live configuration. Never install an unreviewed network response.
const Fs = require('node:fs');
const Path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const source = process.argv[2];
if (!source)
    throw new Error('Supply a reviewed local Docker seccomp profile as the first argument');
const destination = Path.join(__dirname, 'seccomp_profile.json');
const current = JSON.parse(Fs.readFileSync(destination, 'utf8'));
const next = JSON.parse(Fs.readFileSync(source, 'utf8'));
if (next?.defaultAction !== 'SCMP_ACT_ERRNO' ||
    !Array.isArray(next.syscalls) ||
    !next.syscalls.length ||
    !next.syscalls.every(rule => typeof rule?.action === 'string' &&
        Array.isArray(rule.names) &&
        rule.names.length &&
        rule.names.every(name => typeof name === 'string' && name.length))) {
    throw new Error('Expected a deny-by-default Docker seccomp profile with syscall rules');
}
// Retain the project rules already reviewed in the checked-in profile.
const localRules = current.syscalls.filter(rule => rule.comment === 'Allow create user namespaces' ||
    (rule.names.length === 1 && rule.names[0] === 'clone3' && rule.action === 'SCMP_ACT_ERRNO'));
next.syscalls = [
    ...localRules,
    ...next.syscalls.filter(rule => !localRules.some(local => isDeepStrictEqual(local, rule))),
];
const temporary = Fs.mkdtempSync(Path.join(__dirname, '.seccomp-'));
try {
    const file = Path.join(temporary, 'profile.json');
    Fs.writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
    Fs.renameSync(file, destination);
}
finally {
    Fs.rmSync(temporary, { recursive: true, force: true });
}
//# sourceMappingURL=updateSeccompProfile.js.map