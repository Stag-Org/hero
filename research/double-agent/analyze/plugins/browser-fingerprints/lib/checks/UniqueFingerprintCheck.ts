import BaseCheck, {
  CheckType,
  ICheckIdentity,
  ICheckMeta,
} from '@double-agent/analyze/lib/checks/BaseCheck';

export default class UniqueFingerprintCheck extends BaseCheck {
  public readonly prefix = 'GFNG';
  public readonly type = CheckType.OverTime;

  public readonly fingerprint: string;

  // how many of the sessions judged together have this fingerprint, this one included
  private readonly sessionCount: number;

  constructor(identity: ICheckIdentity, meta: ICheckMeta, fingerprint: string, sessionCount = 1) {
    super(identity, meta);
    this.fingerprint = fingerprint;
    this.sessionCount = sessionCount;
  }

  public get signature() {
    return this.id;
  }

  public get args() {
    return [this.fingerprint];
  }

  public override generateHumanScore(
    check: UniqueFingerprintCheck | null,
    profileCountOverTime: number,
  ): number {
    let humanScore = 100;
    super.ensureComparableCheck(check);
    // a fingerprint no other session has is unique, however few sessions there are
    if (!check || check.sessionCount <= 1) return humanScore;

    // Until we're able to perform our own uniqueness probabilities for FingerprintJs, I'm going with the 74% odds
    // mentioned here:
    // https://medium.com/slido-dev-blog/we-collected-500-000-browser-fingerprints-here-is-what-we-found-82c319464dc9
    const oddsOfUniqueId = 0.75;
    const oddsOfSameId = 1 - oddsOfUniqueId;

    const pctWithSameId = check.sessionCount / profileCountOverTime;

    if (pctWithSameId > oddsOfSameId) {
      const botScore = ((pctWithSameId - oddsOfSameId) / oddsOfUniqueId) * 100;
      humanScore = 100 - botScore;
    }

    return humanScore;
  }
}
