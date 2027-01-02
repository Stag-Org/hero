import { BaseScorer } from './scorers';
import { BaseMatcher } from './matchers';
import Probe from './Probe';
import Layer from './Layer';
import { ICheckType } from './checks/BaseCheck';

const COUNTER_START = 1000;
const owners = new Map<string,string>();
const counters = new WeakMap<Layer,number>();

export default class ProbeBucket {
  public id: string;
  public layerId: string;
  public checkType: ICheckType;
  public userAgentIds: string[];
  public probes: Probe[];
  public matcher: string;
  public scorer: string;
  // user agents for which these probes are optional: only some of the user agent's reference profiles have them
  public optionalUserAgentIds: string[];
  public absentCheckIds: Record<string, string[]> = {};
  // for each of optionalUserAgentIds, which of its reference profiles have these probes
  public optionalReferences: Record<string, IOptionalReferences> = {};

  constructor(
    id: string,
    layerId: string,
    checkType: ICheckType,
    matcher: string,
    scorer: string,
    userAgentIds: string[],
    probes: Probe[],
    optionalUserAgentIds: string[] = [],
  ) {
    this.id = id;
    this.optionalUserAgentIds = optionalUserAgentIds;
    this.layerId = layerId;
    this.checkType = checkType;
    this.userAgentIds = userAgentIds;
    this.matcher = matcher;
    this.scorer = scorer;
    this.probes = probes;
    if (probes.some(x => x.checkType !== checkType)) {
      throw new Error('Probes within a ProbeBucket must share the same CheckType');
    }
  }

  public toJSON(): any {
    return {
      id: this.id,
      layerId: this.layerId,
      checkType: this.checkType,
      userAgentIds: this.userAgentIds,
      matcher: this.matcher,
      scorer: this.scorer,
      ...(Object.keys(this.absentCheckIds).length ? { absentCheckIds: this.absentCheckIds } : {}),
      probeIds: this.probes.map(p => p.id),
      ...(this.optionalUserAgentIds.length
        ? { optionalUserAgentIds: this.optionalUserAgentIds }
        : {}),
      ...(Object.keys(this.optionalReferences).length
        ? { optionalReferences: this.optionalReferences }
        : {}),
    };
  }

  public static create(
    layer: Layer,
    probes: Probe[],
    userAgentIds: string[],
    matcher: Constructable<BaseMatcher>,
    scorer: Constructable<BaseScorer>,
    optionalUserAgentIds: string[] = [],
  ): ProbeBucket {
    const id = generateId(layer);
    const layerId = layer.id;
    const checkType = probes[0].checkType;
    return new this(
      id,
      layerId,
      checkType,
      matcher.name,
      scorer.name,
      userAgentIds,
      probes,
      optionalUserAgentIds,
    );
  }

  public static load(probeBucketObj: any, probesById: { [id: string]: Probe }): ProbeBucket {
    const probes = probeBucketObj.probeIds.map(id => probesById[id]);
    const { id, layerId, checkType, userAgentIds, matcher, scorer, optionalUserAgentIds } =
      probeBucketObj;
    const bucket = new this(
      id,
      layerId,
      checkType,
      matcher,
      scorer,
      userAgentIds,
      probes,
      optionalUserAgentIds,
    );
    bucket.absentCheckIds = probeBucketObj.absentCheckIds ?? {};
    bucket.optionalReferences = probeBucketObj.optionalReferences ?? {};
    return bucket;
  }
}

// HELPERS //////

function generateId(layer: Layer): string {
  const owner=owners.get(layer.key);
  if (owner && owner!==layer.pluginId) throw new Error(`Layer key (${layer.key}) already assigned to ${owner} plugin.`);
  owners.set(layer.key,layer.pluginId);
  const count=(counters.get(layer) ?? COUNTER_START)+1;
  counters.set(layer,count);
  return `${layer.key}-${count}`;
}

// TYPES //////

// profile keys (see ICheckIdentity)
export interface IOptionalReferences {
  present: string[];
  absent: string[];
}

type Constructable<T> = new (...args: any[]) => T;
