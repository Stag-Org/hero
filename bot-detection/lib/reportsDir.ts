import * as Path from 'path';

/**
 * Where full reports go: bot-detection/reports in the source tree (gitignored), or HERO_BOT_DETECTION_REPORTS.
 * Tests run from the build folder, so the source tree is found from there.
 */
export default function reportsDir(): string {
  if (process.env.HERO_BOT_DETECTION_REPORTS)
    return Path.resolve(process.env.HERO_BOT_DETECTION_REPORTS);
  const workspaceDir = Path.resolve(__dirname, '..');
  const buildMarker = `${Path.sep}build${Path.sep}bot-detection`;
  const sourceWorkspaceDir = workspaceDir.endsWith(buildMarker)
    ? workspaceDir.slice(0, -buildMarker.length) + `${Path.sep}bot-detection`
    : workspaceDir;
  return Path.join(sourceWorkspaceDir, 'reports');
}
