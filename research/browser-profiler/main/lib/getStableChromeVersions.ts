import Axios from 'axios';

/**
 * versions.json of Stag-Org/chrome-versions (CHROME_VERSIONS_REPO to override). The repository is
 * private, so it is read through the GitHub API when CHROME_VERSIONS_TOKEN, GITHUB_TOKEN or GH_TOKEN
 * is set.
 */
function getChromeVersionsJsonRequest(): { url: string; headers?: Record<string, string> } {
  const repo = process.env.CHROME_VERSIONS_REPO || 'Stag-Org/chrome-versions';
  const token =
    process.env.CHROME_VERSIONS_TOKEN || process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) return { url: `https://raw.githubusercontent.com/${repo}/main/versions.json` };
  return {
    url: `https://api.github.com/repos/${repo}/contents/versions.json?ref=main`,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.raw+json' },
  };
}

export default async function getStableChromeVersions(
  take: number,
): Promise<IStableChromeVersion[]> {
  const { url, headers } = getChromeVersionsJsonRequest();
  const response = await Axios.get<IChromeVersions>(url, {
    headers,
    responseType: 'json',
  });

  const versionsByMajorPresorted: {
    [major: number]: IStableChromeVersion;
  } = {};
  for (const [version, support] of Object.entries(response.data)) {
    const parts = version.split('.').filter(Boolean).map(Number);
    const major = parts[0];
    versionsByMajorPresorted[major] ??= { id: `chrome-${major}-0`, major, versions: [] };
    versionsByMajorPresorted[major].versions.push({
      fullVersion: version,
      patch: parts[3],
      linux: !!support.linux,
      mac: !!support.mac,
      win: !!support.win32,
    });
    versionsByMajorPresorted[major].versions.sort((a, b) => b.patch - a.patch);
  }

  return Object.entries(versionsByMajorPresorted)
    .sort((a, b) => {
      return Number(b[0]) - Number(a[0]);
    })
    .map(x => x[1])
    .slice(0, take);
}

export interface IChromeVersions {
  [versionNumber: string]: {
    mac_arm64: string;
    mac: string;
    linux: string;
    linux_rpm: string;
    win32: string;
    win64: string;
  };
}

export interface IStableChromeVersion {
  id: string;
  major: number;
  versions: {
    fullVersion: string;
    patch: number;
    linux: boolean;
    mac: boolean;
    win: boolean;
  }[];
}

export function requireBrowserMatch<T extends { id: string }>(
  candidates: T[],
  filter?: string,
): T[] {
  if (!filter) return candidates;
  const selected = candidates.filter(item => item.id.includes(filter));
  if (!selected.length) throw new Error(`No supported version matches BROWSER_ID=${filter}`);
  return selected;
}
