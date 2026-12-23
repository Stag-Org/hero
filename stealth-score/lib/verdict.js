"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.compare = compare;
exports.publicSummary = publicSummary;
const severity = { na: 0, pass: 0, warn: 1, fail: 2 };
/**
 * A check counts against Hero only when Hero does worse than the control (warn or fail where the control passes,
 * fail where it warns). A check the control never reported counts as passed by it. A check Hero has no result for
 * ('na', or left out) is missing, not passed (#221).
 */
function compare(detector, profile, heroChecks, controlChecks, baseline) {
    const control = new Map(controlChecks.map(x => [x.id, x.status]));
    const heroStatus = new Map(heroChecks.map(x => [x.id, x.status]));
    const hasResult = (status) => status ? status !== 'na' : !!detector.reportsFailuresOnly;
    const worse = [];
    const failingForBoth = [];
    const missing = new Set();
    for (const check of heroChecks) {
        if (check.status === 'na') {
            if (hasResult(control.get(check.id)))
                missing.add(check.id);
            continue;
        }
        const heroSeverity = severity[check.status];
        const controlSeverity = severity[control.get(check.id) ?? 'pass'];
        if (heroSeverity > controlSeverity)
            worse.push(check.id);
        else if (heroSeverity > 0 && controlSeverity > 0)
            failingForBoth.push(check.id);
    }
    const osBound = profile.matchesHost
        ? []
        : worse.filter(id => detector.osBoundChecks?.some(x => id === x || id.startsWith(`${x}.`)));
    const counted = worse.filter(id => !osBound.includes(id));
    const entries = baseline.filter(x => x.check.startsWith(`${detector.id}/`) && (!x.profiles || x.profiles.includes(profile.id)));
    const entryFor = (id) => entries.find(x => x.check === `${detector.id}/${id}`);
    const newFailures = counted.filter(id => !entryFor(id)).sort();
    const knownFailures = counted
        .filter(id => entryFor(id))
        .map(id => ({ check: id, issue: entryFor(id).issue }))
        .sort((a, b) => a.check.localeCompare(b.check));
    const fixed = [];
    for (const entry of entries) {
        if (entry.mayPass || !entry.issue)
            continue;
        const id = entry.check.slice(detector.id.length + 1);
        if (counted.includes(id))
            continue;
        // a check that is gone from Hero's results isn't fixed: the detector no longer reports it (unless the detector
        // lists only what it flags)
        if (!hasResult(heroStatus.get(id)))
            missing.add(id);
        else
            fixed.push({ check: id, issue: entry.issue });
    }
    return {
        detector: detector.id,
        profile: profile.id,
        newFailures,
        knownFailures,
        fixed,
        missing: [...missing].sort(),
        osBound: osBound.sort(),
        failingForBoth: failingForBoth.sort(),
        checks: heroChecks.length,
        informational: !!detector.informational,
    };
}
/**
 * One line per detector and profile for the public log: counts, plus the ids of new failures and of fixed baseline
 * entries (those need a change in this repository either way). Known failures are listed by count only.
 */
function publicSummary(comparisons) {
    const lines = [];
    for (const x of comparisons) {
        const parts = [
            `${x.checks} checks`,
            `${x.newFailures.length} new`,
            `${x.knownFailures.length} known`,
            `${x.fixed.length} fixed`,
            `${x.missing.length} missing`,
            `${x.osBound.length} OS-bound`,
            `${x.failingForBoth.length} failing for both`,
        ];
        let line = `${x.detector} (${x.profile}${x.informational ? ', information only' : ''}): ${parts.join(', ')}`;
        if (x.newFailures.length && !x.informational)
            line += `\n  new: ${x.newFailures.join(', ')}`;
        if (x.fixed.length && !x.informational) {
            line += `\n  now passing (remove from baseline.json): ${x.fixed.map(f => `${f.check}${f.issue ? ` (#${f.issue})` : ''}`).join(', ')}`;
        }
        if (x.missing.length && !x.informational)
            line += `\n  no result for Hero: ${x.missing.join(', ')}`;
        lines.push(line);
    }
    return lines.join('\n');
}
//# sourceMappingURL=verdict.js.map