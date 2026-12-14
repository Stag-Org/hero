import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';

/**
 * Device values Chrome sets itself over the DevTools protocol, so no page script replaces a getter for them (#46).
 * A replaced getter can be found by a page (see test/tamper.test.ts); a value Chrome reports natively can't.
 *
 * Measured on Chrome 130, 135, 143 and 158 (Linux, new headless). Each command acts on the target it is sent to,
 * so the emulator sends it to every page, out-of-process frame and worker:
 *
 * - Emulation.setHardwareConcurrencyOverride: navigator.hardwareConcurrency in the page, its same-process frames,
 *   and in a dedicated, shared or service worker when sent to the worker's own target. All four Chrome versions.
 * - Network.overrideNetworkState: navigator.connection (rtt, downlink, effectiveType) in the renderer process the
 *   target runs in, which includes its same-site workers. Sessions in other browser contexts keep their own values.
 *   Chrome 142 and later (the command is missing in 135 and present in 143; protocol revision 1518305 added it).
 *   Dedicated workers answer "Not supported" and take the value of their page's process.
 *
 * Chrome adds its usual rounding and noise to these values, as it does for real network measurements.
 */
export interface INativeDeviceOverrides {
  // navigator.hardwareConcurrency; undefined leaves the host's
  hardwareConcurrency?: number;
  // navigator.connection.rtt in ms; undefined leaves the host's (or the injected script sets it, before Chrome 142)
  rtt?: number;
}

export default async function setNativeDeviceOverrides(
  devtools: IDevtoolsSession,
  overrides: INativeDeviceOverrides,
): Promise<void> {
  const promises: Promise<any>[] = [];
  if (overrides.hardwareConcurrency) {
    promises.push(
      devtools
        .send('Emulation.setHardwareConcurrencyOverride', {
          hardwareConcurrency: overrides.hardwareConcurrency,
        })
        .catch(error => error),
    );
  }
  if (overrides.rtt !== undefined && overrides.rtt !== null) {
    promises.push(
      devtools
        .send('Network.overrideNetworkState' as any, {
          offline: false,
          latency: overrides.rtt,
          // -1 leaves throughput unlimited: downlink reports Chrome's cap (10 Mbps) like a fast connection
          downloadThroughput: -1,
          uploadThroughput: -1,
        })
        .catch(error => error),
    );
  }
  await Promise.all(promises);
}

export function canDevtoolsOverrideNetworkState(emulationProfile: IEmulationProfile): boolean {
  const major = Number.parseInt(emulationProfile.browserEngine?.fullVersion?.split('.')[0], 10);
  return !Number.isFinite(major) || major >= 142;
}
