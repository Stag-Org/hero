import BaseCheck, {
  CheckType,
  ICheckIdentity,
  ICheckMeta,
} from '@double-agent/analyze/lib/checks/BaseCheck';

export default class SessionFingerprintCheck extends BaseCheck {
  public readonly prefix = 'SFNG';
  public readonly type = CheckType.Individual;

  private readonly fingerprints: string[];

  constructor(identity: ICheckIdentity, meta: ICheckMeta, fingerprints: string[]) {
    super(identity, meta);
    this.fingerprints = fingerprints;
  }

  public get signature() {
    return `${this.meta}:${this.constructor.name}`;
  }

  public get args() {
    return [this.fingerprints];
  }

  // The fingerprint must stay the same across a session's pages. One sample proves nothing: when the reference
  // browser reported it on several pages, the tested one must too (#236).
  public override generateHumanScore(check: SessionFingerprintCheck | null): number {
    super.generateHumanScore(check);
    if (!check?.fingerprints.length) return 0;
    const samplesNeeded = Math.min(2, this.fingerprints.length);
    if (check.fingerprints.length < samplesNeeded) return 0;
    const allMatch = check.fingerprints.every(x => x === check.fingerprints[0]);
    return allMatch ? 100 : 0;
  }
}
