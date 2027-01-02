import * as Path from 'path';
import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
import ProbeBucketGenerator, { IProbeBucketMeta } from './ProbeBucketGenerator';
import ProbeBucket, { IOptionalReferences } from './ProbeBucket';
import Layer from './Layer';
import BaseCheck, { CheckType, ICheckMeta, ICheckType } from './checks/BaseCheck';
import Probe from './Probe';

export default abstract class Plugin {
  public id: string;
  public dir: string;
  public summary: string;
  public evaluatedProbes = 0;
  public probeBuckets: ProbeBucket[] = [];
  public layers: Layer[] = [];

  constructor(pluginDir: string) {
    this.dir = pluginDir;
    this.id = Path.basename(pluginDir);
    // eslint-disable-next-line global-require,import/no-dynamic-require
    const packageJson = require(`${pluginDir}/package.json`);
    if (packageJson) {
      this.summary = packageJson.description;
    }
  }

  public get probes(): Probe[] {
    const probesById: { [id: string]: Probe } = {};
    this.probeBuckets.forEach(bucket =>
      bucket.probes.forEach(probe => (probesById[probe.id] = probe)),
    );
    return Object.values(probesById);
  }

  // whether any individual probe applies to this user agent: without one, its data can't be scored (#217). Over-time
  // probes don't count: runIndividual doesn't use them.
  public hasProbesFor(userAgentId: string): boolean {
    return this.probeBuckets.some(
      x =>
        x.checkType === CheckType.Individual &&
        x.probes.length &&
        (!x.userAgentIds.length || x.userAgentIds.includes(userAgentId)),
    );
  }

  // Whether the profile has what runIndividual scores. A profile saved before its collection finished may not.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public isMeasured(profile: IBaseProfile): boolean {
    return true;
  }

  public abstract initialize(profiles: IBaseProfile[]): void;
  public runIndividual?(profile: IBaseProfile): IResultFlag[];
  // sessionProfiles: the profiles of every session judged together, this one's included
  public runOverTime?(profile: IBaseProfile, sessionProfiles: IBaseProfile[]): IResultFlag[];

  /**
   * Marks which reference profile made each check: several machines can profile one user agent, and a probe only
   * some of them made is optional (see ProbeBucketGenerator).
   */
  protected fromProfile<T extends BaseCheck>(profileIndex: number, checks: T[]): T[] {
    for (const check of checks) {
      check.identity = { ...check.identity, profileKey: String(profileIndex) };
    }
    return checks;
  }

  protected initializeProbes(meta: IProbeBucketMeta): void {
    if (meta.layerKey) meta.layerKey = meta.layerKey.toLowerCase();
    const probeBucketGenerator = new ProbeBucketGenerator(this.id, meta);
    this.layers.push(probeBucketGenerator.layer);
    // a DOM layer has a bucket per check (100,000 and more): push(...buckets) overflows the stack
    for (const probeBucket of probeBucketGenerator.probeBuckets) {
      this.probeBuckets.push(probeBucket);
    }
  }

  protected runProbes(
    layerKey: string,
    userAgentId: string,
    checks: BaseCheck[],
    profileCountOverTime?: number,
    options: IRunProbesOptions = {},
  ): IResultFlag[] {
    layerKey = layerKey.toLowerCase();
    const flags: IResultFlag[] = [];
    const checkType = profileCountOverTime ? CheckType.OverTime : CheckType.Individual;
    const checksBySignature: { [signature: string]: BaseCheck } = {};
    const checksById = new Map<string,Set<string>>();
    for (const check of checks) {
      if(!checksById.has(check.id)) checksById.set(check.id,new Set());
      checksById.get(check.id).add(check.signature);
      checksBySignature[check.signature] = check;
    }
    const layer = this.layers.find(x => x.key === layerKey);
    if (!layer) throw new Error(`${this.id} plugin missing layer key: ${layerKey}`);

    const probeBuckets = this.probeBuckets.filter(x => {
      return (
        x.layerId === layer.id && (!x.userAgentIds.length || x.userAgentIds.includes(userAgentId))
      );
    });

    const expected = new Set<string>();
    for (const bucket of probeBuckets) {
      for (const probe of bucket.probes) {
        if (probe.checkType === checkType) expected.add(probe.check.signature);
      }
    }
    // A probe that only some of this user agent's reference profiles made (several machines) is optional: missing
    // it is fine as long as the tested browser matches another probe of the same check.
    const matchedCheckIds = new Set<string>();
    const requiredCheckIds = new Set<string>();
    const optionalResultsByCheckId = new Map<string, IOptionalResult[]>();
    for (const probeBucket of probeBuckets) {
      const isOptional = probeBucket.optionalUserAgentIds?.includes(userAgentId);
      for (const probe of probeBucket.probes) {
        if (probe.checkType !== checkType || options.ignoreProbe?.(probe)) continue;
        if (!isOptional) requiredCheckIds.add(probe.check.id);
        if (
          isOptional &&
          !checksById.has(probe.check.id) &&
          probeBucket.absentCheckIds?.[userAgentId]?.includes(probe.check.id)
        )
          continue;
        const toCheck = checksBySignature[probe.check.signature];
        const humanScore = probe.check.generateHumanScore(toCheck, profileCountOverTime);

        this.evaluatedProbes++;
        let optionalResult: IOptionalResult;
        if (isOptional) {
          optionalResult = { references: probeBucket.optionalReferences?.[userAgentId] };
          if (!optionalResultsByCheckId.has(probe.check.id)) {
            optionalResultsByCheckId.set(probe.check.id, []);
          }
          optionalResultsByCheckId.get(probe.check.id).push(optionalResult);
        }
        if (humanScore >= 100) {
          matchedCheckIds.add(probe.check.id);
          continue;
        }
        const observed = checksById.get(probe.check.id);
        // Other members of a multi-valued check are not evidence against the missing value.
        const onlyValue = observed?.size === 1 ? observed.values().next().value : undefined;
        const invalidCheckSignature = toCheck?.signature ??
          (onlyValue && !expected.has(onlyValue) ? onlyValue : '[None Provided]');
        const flag: IResultFlag = {
          pluginId: this.id,
          userAgentId,
          humanScore,
          probeId: probe.id,
          probeBucketId: probeBucket.id,
          checkId: probe.check.id,
          checkSignature: probe.check.signature,
          invalidCheckSignature,
          checkName: probe.checkName,
          checkType: probe.checkType,
          checkMeta: probe.checkMeta,
          toCheckArgs: toCheck?.args,
        };
        if (isOptional) optionalResult.flag = flag;
        else flags.push(flag);
      }
    }
    for (const [checkId, results] of optionalResultsByCheckId) {
      const flag = results.find(x => x.flag)?.flag;
      if (!flag) continue;
      // probes saved before optionalReferences don't say which reference made them: any match will do
      const isMatch = results.every(x => x.references)
        ? matchesOneReference(results, requiredCheckIds.has(checkId) || !checksById.has(checkId))
        : matchedCheckIds.has(checkId);
      if (!isMatch) flags.push(flag);
    }

    if (options.extraCheckKey) {
      const { extraCheckKey } = options;
      flags.push(
        ...this.flagExtraChecks(userAgentId, checks, checkType, probeBuckets, extraCheckKey),
      );
    }

    return flags;
  }

  /**
   * The probes only say what the reference browsers sent, so a check of something they never sent (an extra TLS
   * extension, header or window property) matches no probe and would go unnoticed. This flags each such check:
   * one whose key (eg its path) no probe for this user agent has.
   */
  private flagExtraChecks(
    userAgentId: string,
    checks: BaseCheck[],
    checkType: ICheckType,
    probeBuckets: ProbeBucket[],
    extraCheckKey: (check: BaseCheck) => string | undefined,
  ): IResultFlag[] {
    const expectedKeys = new Set<string>();
    for (const probeBucket of probeBuckets) {
      for (const probe of probeBucket.probes) {
        const key = extraCheckKey(probe.check);
        if (key) expectedKeys.add(key);
      }
    }

    const flags: IResultFlag[] = [];
    const flaggedKeys = new Set<string>();
    for (const check of checks) {
      if (check.type !== checkType) continue;
      const key = extraCheckKey(check);
      if (!key || expectedKeys.has(key) || flaggedKeys.has(key)) continue;
      flaggedKeys.add(key);
      flags.push({
        pluginId: this.id,
        userAgentId,
        humanScore: 0,
        probeId: `extra:${key}`,
        probeBucketId: 'extra',
        checkId: `${key}:${extraCheckName}`,
        checkSignature: '[None expected]',
        invalidCheckSignature: check.signature,
        checkName: extraCheckName,
        checkType,
        checkMeta: check.meta,
        toCheckArgs: check.args,
      });
    }
    return flags;
  }
}

interface IOptionalResult {
  references?: IOptionalReferences;
  // unset: the probe matched
  flag?: IResultFlag;
}

/**
 * Whether the tested values of one check include all those of at least one reference profile. Two references with
 * [AAC, Opus] and [AAC, FLAC] accept either list, but not AAC alone.
 */
function matchesOneReference(results: IOptionalResult[], isMatchWithoutProbes: boolean): boolean {
  const { present, absent } = results[0].references;
  return [...present, ...absent].some(profileKey => {
    const ofReference = results.filter(x => x.references.present.includes(profileKey));
    return ofReference.length ? ofReference.every(x => !x.flag) : isMatchWithoutProbes;
  });
}

// the checkName of a flag for something the reference browsers don't send
export const extraCheckName = 'Extra';

export interface IRunProbesOptions {
  // Flag every check whose key (eg the header name or property path) matches no probe of this user agent
  extraCheckKey?: (check: BaseCheck) => string | undefined;
  // Skip a saved probe whose expected value doesn't hold for a real browser
  ignoreProbe?: (probe: Probe) => boolean;
}

export interface IResultFlag {
  userAgentId: string;
  humanScore: number;
  probeId: string;
  pluginId: string;
  probeBucketId: string;
  checkId: string;
  checkSignature: string;
  invalidCheckSignature: string;
  checkName: string;
  checkType: ICheckType;
  checkMeta: ICheckMeta;
  toCheckArgs: any[];
}
