"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = reportsDir;
const Path = require("path");
/**
 * Where full reports go: stealth-score/reports in the source tree (gitignored), or HERO_STEALTH_SCORE_REPORTS.
 * Tests run from the build folder, so the source tree is found from there.
 */
function reportsDir() {
    if (process.env.HERO_STEALTH_SCORE_REPORTS)
        return Path.resolve(process.env.HERO_STEALTH_SCORE_REPORTS);
    const workspaceDir = Path.resolve(__dirname, '..');
    const buildMarker = `${Path.sep}build${Path.sep}stealth-score`;
    const sourceWorkspaceDir = workspaceDir.endsWith(buildMarker)
        ? workspaceDir.slice(0, -buildMarker.length) + `${Path.sep}stealth-score`
        : workspaceDir;
    return Path.join(sourceWorkspaceDir, 'reports');
}
//# sourceMappingURL=reportsDir.js.map