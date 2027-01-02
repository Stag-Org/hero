import IOperatingSystemVersion from '../interfaces/IOperatingSystemVersion';
import { createOsId, createOsName, createOsVersion } from '../lib/OsUtils';
import { IStatcounterMarketshare } from '../data';

export default class OsMarketshareGenerator {
  private readonly byId: { [key: string]: number } = {};

  constructor(statcounter: {
    osVersions: IStatcounterMarketshare;
    macVersions: IStatcounterMarketshare;
    winVersions: IStatcounterMarketshare;
  }) {
    const { macVersions, osVersions, winVersions } = statcounter;
    for (const report of [macVersions, winVersions]) {
      if (
        report.fromMonthYear !== osVersions.fromMonthYear ||
        report.toMonthYear !== osVersions.toMonthYear
      )
        throw new Error('Market share reports cover different months');
    }
    const winPct = osVersions.results.Windows.map(Number);
    const macPct = winPct.map(
      (_, i) =>
        Number(osVersions.results['OS X']?.[i] ?? 0) + Number(osVersions.results.macOS?.[i] ?? 0),
    );
    for (const [rawOsString, rawValues] of Object.entries(macVersions.results)) {
      const id = extractOsId(rawOsString);
      this.byId[id] = (this.byId[id] ?? 0) + extractMarketshare(rawValues, macPct);
    }

    for (const [rawOsString, rawValues] of Object.entries(winVersions.results)) {
      const id = extractOsId(rawOsString);
      this.byId[id] = (this.byId[id] ?? 0) + extractMarketshare(rawValues, winPct);
    }
  }

  public get(key: string): number {
    return this.byId[key];
  }

  public toJSON(): object {
    return { ...this.byId };
  }
}

// HELPER FUNCTIONS

function averagePercent(counts: number[]): number {
  const avg = Math.round((10 * counts.reduce((tot, vl) => tot + vl, 0)) / counts.length);
  return avg / 10;
}

function extractOsId(rawOsString: string): string {
  const osString = cleanOsString(rawOsString);
  const name = createOsName(osString);
  const version = extractVersion(osString, name);
  return createOsId({ name, version });
}

function extractMarketshare(rawValues: string[], osPct: number[]): number {
  if (rawValues.length !== osPct.length || !osPct.length)
    throw new Error('Incomplete monthly data');
  const percents = rawValues.map((x, i) => (Number(x) * osPct[i]) / 100);
  return averagePercent(percents);
}

function cleanOsString(osString: string): string {
  return osString
    .replace('macOS', 'OS X')
    .replace('mac OS X', 'OS X')
    .replace('OS X 10.15', 'OS X Catalina');
}

function extractVersion(osString: string, osName: string): IOperatingSystemVersion {
  const versionString = osString.replace('Win', '').replace('OS X', '').trim();

  if (versionString === 'Other') {
    return {
      name: versionString,
      major: '0',
      minor: '0',
    };
  }

  // Statcounter can combine a marketing name and a numeric release, e.g. Big Sur 10.16.
  const release = versionString.match(/(?:^|\s)(\d+\.\d+)$/)?.[1] ?? versionString;
  const [majorVersion, minorVersion] = release.split('.');
  return createOsVersion(osName, majorVersion, minorVersion ?? '0');
}
