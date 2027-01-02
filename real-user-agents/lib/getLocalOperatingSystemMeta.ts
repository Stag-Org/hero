import * as Os from 'os';
import { convertMacOsVersionString } from './OsUtils';
import { convertVersionsToTree, getClosestNumberMatch } from './VersionUtils';
import * as darwinToMacOsVersionMap from '../data/os-mappings/darwinToMacOsVersionMap.json';
import * as windowsToWindowsVersionMap from '../data/os-mappings/windowsToWindowsVersionMap.json';

export default function getLocalOperatingSystemMeta(
  platform = Os.platform(),
  release = Os.release(),
): { name: string; version: string } {
  const name = extractOsName(platform);
  const version = extractOsVersion(platform, release);
  return { name, version };
}

function extractOsName(platform: string): string {
  return platformToOsName[platform.toLowerCase()];
}

function extractOsVersion(platform: string, release: string): string {
  let versionStr = '';

  if (platform === 'darwin') {
    versionStr = extractMacOsVersion(release);
  } else if (platform === 'win32') {
    versionStr = extractWindowsVersion(release);
  } // else if linux then no version

  return versionStr.split('.').slice(0, 2).join('-');
}

// Windows 11 still reports kernel version 10.0: only its build number, 22000 and up, tells it apart (#184)
const firstWindows11Build = 22000;

function extractWindowsVersion(release: string): string {
  // there is no guarantee we have an exact match, so let's get the closest
  const [major, minor, build] = release.split('.');
  if (Number(major) === 10 && Number(minor) === 0 && Number(build) >= firstWindows11Build) {
    return windowsVersionMap['11.0'];
  }
  const majors = Object.keys(windowsVersionTree).map(x => Number(x));
  const majorMatch = getClosestNumberMatch(Number(major), majors);
  let versionMatch = `${majorMatch}`;

  const minors = Object.keys(windowsVersionTree[majorMatch]).map(x => Number(x));
  const minorMatch = getClosestNumberMatch(Number(minor), minors);
  versionMatch += `.${minorMatch}`;

  return windowsVersionMap[versionMatch];
}

function extractMacOsVersion(release: string): string {
  // there is no guarantee we have an exact match, so let's get the closest
  const [major, minor, build] = release.split('.');
  const majors = Object.keys(darwinVersionTree).map(x => Number(x));
  const majorMatch = getClosestNumberMatch(Number(major), majors);
  let versionMatch = `${majorMatch}`;

  const minors = Object.keys(darwinVersionTree[majorMatch]).map(x => Number(x));
  const minorMatch = getClosestNumberMatch(Number(minor), minors);
  versionMatch += `.${minorMatch}`;

  const builds = darwinVersionTree[majorMatch][minorMatch];
  if (builds.length && (build || !(versionMatch in darwinToMacOsVersionMap))) {
    const buildMatch = getClosestNumberMatch(Number(build ?? 0), builds.map(Number));
    versionMatch += `.${buildMatch}`;
  }

  const versionString = (darwinToMacOsVersionMap as Record<string, string>)[versionMatch];
  return convertMacOsVersionString(versionString);
}

const platformToOsName: Record<string, string> = {
  darwin: 'mac-os',
  win32: 'windows',
  linux: 'linux',
  aix: 'linux',
  freebsd: 'linux',
  openbsd: 'linux',
  sunos: 'linux',
};

const windowsVersionMap = windowsToWindowsVersionMap as Record<string, string>;
const darwinVersionTree = convertVersionsToTree(Object.keys(darwinToMacOsVersionMap));
const windowsVersionTree = convertVersionsToTree(Object.keys(windowsToWindowsVersionMap));
