import * as Fs from 'fs';
import * as Path from 'path';

/**
 * Emulator data is generated into staging copies, checked, and only then moved over the real folders (#179). A
 * creator that throws, or output that fails the check, leaves the real data as it was, so the Emulator Data
 * workflow can't commit half a regeneration.
 */
export default class StagedEmulatorData {
  // files every as-<os> folder has, and those written only for a Chrome Hero can launch (browserEngineOption)
  public static readonly osFiles = ['clienthello.json', 'http2-session.json'];
  public static readonly engineOsFiles = [
    'user-agent-hints.json',
    'codecs.json',
    'browser-speech.json',
    'browser-fonts.json',
    'window-chrome.json',
    'window-framing.json',
    'window-navigator.json',
  ];

  private keepForRecovery = false;
  private readonly stagingRoot: string;
  private readonly staged: { realDir: string; stageDir: string; hasEngine: boolean }[] = [];

  /**
   * @param dataDir the emulator data folder. Staging sits next to it (same disk, so the final move is a rename) and
   * outside it (not in the data repository).
   */
  constructor(dataDir: string) {
    this.stagingRoot = Fs.mkdtempSync(
      Path.join(Path.dirname(Path.resolve(dataDir)), '.emulator-data-staging-'),
    );
  }

  /**
   * Returns a staging copy of `realDir` to write into.
   */
  public stage(realDir: string, options: { hasEngine: boolean }): string {
    const stageDir = Path.join(this.stagingRoot, `${this.staged.length}-${Path.basename(realDir)}`);
    if (Fs.existsSync(realDir)) Fs.cpSync(realDir, stageDir, { recursive: true });
    else Fs.mkdirSync(stageDir, { recursive: true });
    this.staged.push({ realDir, stageDir, hasEngine: options.hasEngine });
    return stageDir;
  }

  /**
   * Checks every staged folder, then moves each over its real folder. Throws (and changes nothing) when a check
   * fails.
   */
  public commit(): void {
    const problems = this.staged.flatMap(x =>
      StagedEmulatorData.validate(x.stageDir, x.hasEngine).map(
        problem => `${Path.basename(x.realDir)}: ${problem}`,
      ),
    );
    if (problems.length) {
      throw new Error(`The generated emulator data is incomplete:\n- ${problems.join('\n- ')}`);
    }
    const moved: { realDir: string; stageDir: string; previous?: string; installed: boolean }[] =
      [];
    try {
      for (const { realDir, stageDir } of this.staged) {
        const previous = Fs.existsSync(realDir) ? stageDir + '.previous' : undefined;
        if (previous) Fs.renameSync(realDir, previous);
        const step = { realDir, stageDir, previous, installed: false };
        moved.push(step);
        Fs.renameSync(stageDir, realDir);
        step.installed = true;
      }
    } catch (error) {
      const failures: unknown[] = [];
      for (const step of moved.reverse()) {
        try {
          if (step.installed) Fs.renameSync(step.realDir, step.stageDir);
          if (step.previous) Fs.renameSync(step.previous, step.realDir);
        } catch (rollbackError) {
          failures.push(rollbackError);
        }
      }
      if (failures.length) {
        this.keepForRecovery = true;
        throw new AggregateError(
          [error, ...failures],
          'Restore incomplete. Retained staged files in ' + this.stagingRoot,
        );
      }
      throw error;
    }
    this.discard();
  }

  public discard(): void {
    if (this.keepForRecovery) return;
    Fs.rmSync(this.stagingRoot, { recursive: true, force: true });
  }

  /**
   * Problems with a generated as-chrome-N folder: missing files, or JSON that doesn't parse.
   */
  public static validate(dir: string, hasEngine: boolean): string[] {
    const problems: string[] = [];
    const required = ['config.json', 'headers.json'];
    if (hasEngine) required.push('window-base-framing.json');
    for (const file of required) {
      if (!Fs.existsSync(Path.join(dir, file))) problems.push(`${file} is missing`);
    }

    const osDirs = Fs.readdirSync(dir, { withFileTypes: true }).filter(
      x => x.isDirectory() && x.name.startsWith('as-'),
    );
    if (hasEngine && !osDirs.length) problems.push('no operating system folders');
    for (const osDir of osDirs) {
      const osFiles = [
        ...StagedEmulatorData.osFiles,
        ...(hasEngine ? StagedEmulatorData.engineOsFiles : []),
      ];
      for (const file of osFiles) {
        if (!Fs.existsSync(Path.join(dir, osDir.name, file))) {
          problems.push(`${osDir.name}/${file} is missing`);
        }
      }
    }

    for (const file of Fs.readdirSync(dir, { recursive: true }) as string[]) {
      if (!file.endsWith('.json')) continue;
      try {
        JSON.parse(Fs.readFileSync(Path.join(dir, file), 'utf8'));
      } catch (error) {
        problems.push(`${file} is not valid JSON (${(error as Error).message})`);
      }
    }
    return problems;
  }
}
