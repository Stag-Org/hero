export default interface IUserAgentOption {
  browserName: string;
  browserVersion: IVersion;
  operatingSystemCleanName: string;
  operatingSystemVersion: IVersion;
  uaClientHintsPlatformVersion: string;
  string: string;
}

export interface IVersion {
  major: string;
  // missing when the version has no minor part (eg Windows 10)
  minor?: string;
  patch?: string;
  build?: string;
}
