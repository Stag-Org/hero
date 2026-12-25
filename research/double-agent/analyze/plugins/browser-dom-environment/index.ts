import Plugin, { extraCheckName, IResultFlag } from '@double-agent/analyze/lib/Plugin';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import IProfile from '@double-agent/collect-browser-dom-environment/interfaces/IProfile';
import CheckGenerator from './lib/CheckGenerator';
import { createScopeChecks, scopeOfPath } from './lib/scopes';

export default class BrowserDom extends Plugin {
  initialize(profiles: IProfile[]) {
    const checks: any[] = [];
    for (const [profileIndex, profile] of profiles.entries()) {
      const checkGenerator = new CheckGenerator(profile);
      // each scope has as many checks as the window (100,000 and more): push(...checks) overflows the stack
      for (const check of this.fromProfile(profileIndex, checkGenerator.checks)) checks.push(check);
      for (const check of this.fromProfile(profileIndex, createScopeChecks(profile))) {
        checks.push(check);
      }
    }

    this.initializeProbes({
      layerKey: 'DOM',
      layerName: 'Document Object Model',
      checks,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  override runIndividual(profile: any) {
    const checkGenerator = new CheckGenerator(profile);
    // a worker or iframe scope is checked only once the references have it (older references don't)
    const referenceScopes = new Set(this.probes.map(probe => scopeOfPath(probe.check.meta.path)));
    const scopeChecks = createScopeChecks(profile).filter(check =>
      referenceScopes.has(scopeOfPath(check.meta.path)),
    );
    const checks = [...checkGenerator.checks, ...scopeChecks];
    const flags = this.runProbes('DOM', profile.userAgentId, checks, undefined, {
      // a property no reference has (eg window.cdc_..., added by ChromeDriver)
      extraCheckKey: check => check.meta.path,
    });
    return onlyOutermostExtraPaths(flags);
  }
}

/**
 * An extra object brings extra paths for everything inside it: keep the flag for the object itself.
 */
function onlyOutermostExtraPaths(flags: IResultFlag[]): IResultFlag[] {
  const extraPaths = new Set(
    flags.filter(x => x.checkName === extraCheckName).map(x => x.checkMeta.path),
  );
  return flags.filter(flag => {
    if (flag.checkName !== extraCheckName) return true;
    const parts = flag.checkMeta.path.split('.');
    for (let i = 1; i < parts.length; i += 1) {
      if (extraPaths.has(parts.slice(0, i).join('.'))) return false;
    }
    return true;
  });
}
