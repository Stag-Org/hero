import BaseCheck, {
  CheckType,
  ICheckIdentity,
  ICheckMeta,
} from '@double-agent/analyze/lib/checks/BaseCheck';

export default class SessionFingerprintCheck extends BaseCheck {
  public readonly prefix = 'SFNG';
  public readonly type = CheckType.Individual;

  private readonly fingerprints: string[];
  private readonly samplesNeeded: number;

  // samplesNeeded: by default, what a reference with these fingerprints asks for
  constructor(
    identity: ICheckIdentity,
    meta: ICheckMeta,
    fingerprints: string[],
    samplesNeeded = Math.min(2, fingerprints.length),
  ) {
    super(identity, meta);
    this.fingerprints = fingerprints;
    this.samplesNeeded = samplesNeeded;
  }

  // User agents with the same signature share a probe: references that ask for one sample need their own
  public get signature() {
    return this.samplesNeeded === 1 ? `${this.id}:samples=1` : this.id;
  }

  public get args() {
    return [this.fingerprints];
  }

  // The fingerprint must stay the same across a session's pages. One sample proves nothing: when the reference
  // browser reported it on several pages, the tested one must too (#236).
  public override generateHumanScore(check: SessionFingerprintCheck | null): number {
    super.generateHumanScore(check);
    if (!check?.fingerprints.length) return 0;
    if (check.fingerprints.length < this.samplesNeeded) return 0;
    const allMatch = check.fingerprints.every(x => x === check.fingerprints[0]);
    return allMatch ? 100 : 0;
  }
}
