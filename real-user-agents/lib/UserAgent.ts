import { readFileSync } from 'fs';
import IUserAgent from '../interfaces/IUserAgent';
import { getDataFilePath } from './paths';
import Browsers from './Browsers';
import OperatingSystems from './OperatingSystems';
import IOperatingSystemVersion from '../interfaces/IOperatingSystemVersion';

export default class UserAgent implements IUserAgent {
  public static filePath = getDataFilePath('userAgentsById.json');
  public static byId: IUserAgentsById;

  public id: string;
  public pattern: string;
  public operatingSystemId: string;
  public operatingSystemVersion: IOperatingSystemVersion;
  public browserId: string;
  public browserBaseVersion: [major: number, minor: number, build?: number, patch?: number];
  public marketshare: number;
  public stablePatchVersions: number[];
  public allPatchVersions: number[];
  public uaClientHintsPlatformVersions: string[];

  constructor(entry: IUserAgent) {
    const {
      id,
      pattern,
      operatingSystemId,
      browserId,
      marketshare,
      uaClientHintsPlatformVersions,
      allPatchVersions,
      stablePatchVersions,
      browserBaseVersion,
      operatingSystemVersion,
    } = entry;
    this.id = id;
    this.pattern = pattern;
    this.operatingSystemId = operatingSystemId;
    this.browserId = browserId;
    this.marketshare = marketshare;
    // Optional tuple entries serialized through JSON come back as null.
    const [major, minor, build, patch] = browserBaseVersion;
    this.browserBaseVersion = [major, minor];
    if (build != null) this.browserBaseVersion[2] = build;
    if (patch != null) this.browserBaseVersion[3] = patch;
    this.stablePatchVersions = stablePatchVersions;
    this.allPatchVersions = allPatchVersions;
    this.uaClientHintsPlatformVersions = uaClientHintsPlatformVersions;
    this.operatingSystemVersion = operatingSystemVersion;
  }

  public get browserName(): string {
    return Browsers.byId(this.browserId).name;
  }

  public get operatingSystemName(): string {
    return OperatingSystems.byId(this.operatingSystemId).name;
  }

  // The operating system version stays as recorded: Chrome's own user agents say 10_15_7 on every newer macOS
  public static parse(
    object: { pattern: string },
    patchVersion: number | string | undefined,
  ): string {
    return object.pattern.replace('$patch$', String(patchVersion));
  }

  public static load(object: IUserAgent): UserAgent {
    return new this(object);
  }

  public static all(): IUserAgentsById {
    if (!this.byId) {
      this.byId = JSON.parse(readFileSync(this.filePath, 'utf8'));
      for (const [id, entry] of Object.entries(this.byId)) {
        this.byId[id] = UserAgent.load(entry);
      }
    }
    return this.byId;
  }
}

interface IUserAgentsById {
  [id: string]: UserAgent;
}
