import BaseCheck, {
  CheckType,
  ICheckIdentity,
  ICheckMeta,
} from '@double-agent/analyze/lib/checks/BaseCheck';

export default class ExpectedValueCheck extends BaseCheck {
  public readonly prefix = 'EVAL';
  public readonly type = CheckType.Individual;

  private readonly expectedValue: string | number;
  private readonly value: string | number;

  constructor(
    identity: ICheckIdentity,
    meta: ICheckMeta,
    expectedValue: string | number,
    value: string | number,
  ) {
    super(identity, meta);
    this.expectedValue = expectedValue;
    this.value = value;
  }

  public get signature() {
    return `${this.id}:${this.expectedValue}`;
  }

  public get args() {
    return [this.expectedValue, this.value];
  }

  // The signature holds only the expected value (from the user agent id), so the tested profile always has a check
  // to compare with: its value decides the score.
  public override generateHumanScore(check: ExpectedValueCheck | null): number {
    super.generateHumanScore(check);
    if (!check) return 0;
    return check.value === this.expectedValue ? 100 : 0;
  }
}
