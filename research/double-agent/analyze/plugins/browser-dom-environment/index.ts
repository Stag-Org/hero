import Plugin, { extraCheckName, IResultFlag } from '@double-agent/analyze/lib/Plugin';
import { PositiveMatcher } from '@double-agent/analyze/lib/matchers';
import { DiffGradient } from '@double-agent/analyze/lib/scorers';
import DecimalLengthCheck from '@double-agent/analyze/lib/checks/DecimalLengthCheck';
import NumberLengthCheck from '@double-agent/analyze/lib/checks/NumberLengthCheck';
import IProfile from '@double-agent/collect-browser-dom-environment/interfaces/IProfile';
import CheckGenerator, { isClockPath } from './lib/CheckGenerator';
import FlagsCheck from './lib/checks/FlagsCheck';
import { createScopeChecks, scopeOfPath } from './lib/scopes';

export default class BrowserDom extends Plugin {
  initialize(allProfiles: IProfile[]) {
    const profiles = allProfiles.filter(x => this.isMeasured(x));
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
      profiles,
      matcher: PositiveMatcher,
      scorer: DiffGradient,
    });
  }

  // every check starts from the main window over https: a run that stopped before it has nothing to score
  override isMeasured(profile: IProfile): boolean {
    return !!(profile.data as any)?.https;
  }

  override runIndividual(profile: any) {
    const checkGenerator = new CheckGenerator(profile);
    // a worker or iframe scope is checked only once this user agent's references have it (older ones don't)
    const referenceScopes = new Set<string>();
    for (const bucket of this.probeBuckets) {
      if (bucket.userAgentIds.length && !bucket.userAgentIds.includes(profile.userAgentId))
        continue;
      for (const probe of bucket.probes) referenceScopes.add(scopeOfPath(probe.checkMeta.path));
    }
    const scopeChecks = createScopeChecks(profile).filter(check =>
      referenceScopes.has(scopeOfPath(check.meta.path)),
    );
    const checks = [...checkGenerator.checks, ...scopeChecks];
    const flags = this.runProbes('DOM', profile.userAgentId, checks, undefined, {
      // a property no reference has (eg window.cdc_..., added by ChromeDriver). Having no flags doesn't count: probes
      // saved before that was checked don't have a property that only its lack of flags was recorded for.
      extraCheckKey: check =>
        check instanceof FlagsCheck && !check.args[0].length ? undefined : check.meta.path,
      // probes saved when a clock's value was compared by its number of digits
      ignoreProbe: probe =>
        isClockPath(probe.checkMeta.path) &&
        [DecimalLengthCheck.name, NumberLengthCheck.name].includes(probe.checkName),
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
