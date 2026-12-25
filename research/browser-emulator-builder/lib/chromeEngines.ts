// import = require, not a namespace import: under the module settings a namespace import of this JSON array is a
// copy without the Array methods (#374)
import stableChromeVersions = require('@stag-org/real-user-agents/data/stableChromeVersions.json');

export type IChromeEngines = typeof stableChromeVersions;

/** The stable Chrome versions the emulator data is generated for: Chrome 115 and later. */
export default function chromeEngines(): IChromeEngines {
  return stableChromeVersions.filter(x => x.majorVersion >= 115);
}
