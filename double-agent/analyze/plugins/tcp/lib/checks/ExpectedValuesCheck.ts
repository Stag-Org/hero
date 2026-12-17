import BaseCheck, {
  CheckType,
  ICheckIdentity,
  ICheckMeta,
} from '@double-agent/analyze/lib/checks/BaseCheck';

export default class ExpectedValuesCheck extends BaseCheck {
  public readonly prefix = 'EVLS';
  public readonly type = CheckType.Individual;

  private readonly expectedValues: (string | number)[];
  private readonly value: string | number;

  constructor(
    identity: ICheckIdentity,
    meta: ICheckMeta,
    expectedValues: (string | number)[],
    value: string | number,
  ) {
    super(identity, meta);
    this.expectedValues = expectedValues;
    this.value = value;
  }

  public get signature() {
    return `${this.id}:${this.expectedValues.join(',')}`;
  }

  public get args() {
    return [this.expectedValues, this.value];
  }

  // The signature holds only the expected values (from the user agent id), so the tested profile always has a check
  // to compare with: its value decides the score.
  public override generateHumanScore(check: ExpectedValuesCheck | null): number {
    super.generateHumanScore(check);
    if (!check) return 0;
    return this.expectedValues.includes(check.value) ? 100 : 0;
  }
}
