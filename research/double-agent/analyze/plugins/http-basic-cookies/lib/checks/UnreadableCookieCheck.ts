import BaseCheck, {
  CheckType,
  ICheckIdentity,
  ICheckMeta,
} from '@double-agent/analyze/lib/checks/BaseCheck';
import ICookieGetDetails from '../../interfaces/ICookieGetDetails';
import ICookieSetDetails from '../../interfaces/ICookieSetDetails';

export default class UnreadableCookieCheck extends BaseCheck {
  public readonly prefix = 'UCOO';
  public readonly type = CheckType.Individual;

  private readonly setDetails: ICookieSetDetails;
  private readonly getDetails: ICookieGetDetails;

  constructor(
    identity: ICheckIdentity,
    meta: ICheckMeta,
    setDetails: ICookieSetDetails,
    getDetails: ICookieGetDetails,
  ) {
    super(identity, meta);
    this.setDetails = setDetails;
    this.getDetails = getDetails;
  }

  // Whether one getter can read the cookie: readable and unreadable are two values of this check. The signature keeps
  // its own form, which the saved probe ids are looked up by.
  public override get id(): string {
    return `${this.meta.path}:CookieCheck:${this.getDetails.getter}`;
  }

  public get signature() {
    const setDetails = Object.keys(this.setDetails)
      .sort()
      .map(k => this.setDetails[k])
      .join(',');
    const getDetails = Object.keys(this.getDetails)
      .sort()
      .map(k => this.getDetails[k])
      .join(',');
    return `${super.id}:${setDetails};${getDetails}`;
  }

  public get args() {
    return [this.setDetails, this.getDetails];
  }
}
