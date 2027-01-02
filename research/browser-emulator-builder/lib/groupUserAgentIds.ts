import BrowserProfiler from '@stag-org/unblocked-browser-profiler';

/**
 * The profiled user agents to make emulator data from, by browser. Linux profiles (self-hosted machines) are left out:
 * Hero emulates Windows and macOS only, and would read an as-linux folder as a Windows version.
 */
export default function groupUserAgentIds(): { [browserId: string]: string[] } {
  const userAgentIdsByBrowserId: { [browserId: string]: string[] } = {};
  for (const userAgentId of BrowserProfiler.userAgentIds) {
    const { browserId, operatingSystemId } =
      BrowserProfiler.extractMetaFromUserAgentId(userAgentId);
    if (operatingSystemId === 'linux') continue;
    userAgentIdsByBrowserId[browserId] ??= [];
    userAgentIdsByBrowserId[browserId].push(userAgentId);
  }
  return userAgentIdsByBrowserId;
}
