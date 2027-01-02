import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
import ProbeBucket, { IOptionalReferences } from './ProbeBucket';
import Probe from './Probe';
import Layer from './Layer';
import { BaseMatcher } from './matchers';
import { BaseScorer } from './scorers';
import BaseCheck, { ICheckType } from './checks/BaseCheck';
import extractBrowserGroupings from './extractBrowserGroupings';

export default class ProbeBucketGenerator {
  public readonly layer: Layer;
  public readonly probeBuckets: any[] = [];
  public probeCount = 0;
  public probeBucketCount = 0;

  public bucketedCheckCount = 0;
  public bucketedProbeCount = 0;

  private readonly meta: IProbeBucketMeta;

  constructor(pluginId: string, meta: IProbeBucketMeta) {
    this.meta = meta;

    const layerKey = Layer.extractKeyFromProbeMeta(meta);
    this.layer = Layer.create(layerKey, meta.layerName, pluginId);

    // convert checks array to object by id
    const universalCheckSignatures: Set<string> = new Set();
    const userAgentIdsByCheckSignature: { [path: string]: Set<string> } = {};
    const probesByCheckSignature: { [signature: string]: Probe } = {};
    // several machines can profile one user agent: a probe only some of them made is optional for it
    const profileKeysByUserAgentId = new Map<string, Set<string>>();
    const profileKeysBySignatureAndUserAgentId = new Map<string, Set<string>>();
    const profilesByCheckId = new Map<string, Set<string>>();
    const addProfileKey = (userAgentId: string, profileKey: string): void => {
      if (!profileKeysByUserAgentId.has(userAgentId)) {
        profileKeysByUserAgentId.set(userAgentId, new Set());
      }
      profileKeysByUserAgentId.get(userAgentId).add(profileKey);
    };
    // a profile that made no checks counts too: what the others made is optional
    for (const [profileIndex, { userAgentId }] of meta.profiles.entries()) {
      addProfileKey(userAgentId, String(profileIndex));
    }
    for (const check of meta.checks) {
      const signature = check.signature;
      probesByCheckSignature[signature] =
        probesByCheckSignature[signature] || Probe.create(check, pluginId);
      const { userAgentId, profileKey = '' } = check.identity;
      if (userAgentId) {
        userAgentIdsByCheckSignature[signature] ??= new Set();
        userAgentIdsByCheckSignature[signature].add(userAgentId);
        addProfileKey(userAgentId, profileKey);
        const idKey = JSON.stringify([userAgentId, check.id]);
        if (!profilesByCheckId.has(idKey)) profilesByCheckId.set(idKey, new Set());
        profilesByCheckId.get(idKey).add(profileKey);
        const key = `${signature}\n${userAgentId}`;
        if (!profileKeysBySignatureAndUserAgentId.has(key)) {
          profileKeysBySignatureAndUserAgentId.set(key, new Set());
        }
        profileKeysBySignatureAndUserAgentId.get(key).add(profileKey);
      } else if (check.identity.isUniversal) {
        universalCheckSignatures.add(signature);
      } else {
        throw new Error(`Check is missing userAgentId and is not universal: ${check.signature}`);
      }
    }

    // organize initial groups
    const groupsById: {
      [groupId: string]: {
        userAgentIds: string[];
        optionalUserAgentIds: string[];
        optionalReferences: Record<string, IOptionalReferences>;
        checkType: ICheckType;
        checkSignatures: string[];
      };
    } = {};
    for (const checkSignature of Object.keys(userAgentIdsByCheckSignature)) {
      const probe = probesByCheckSignature[checkSignature];
      const checkType = probe.check.type;
      const userAgentIds = Array.from(userAgentIdsByCheckSignature[checkSignature]).sort();
      const optionalUserAgentIds = userAgentIds.filter(
        userAgentId =>
          profileKeysBySignatureAndUserAgentId.get(`${checkSignature}\n${userAgentId}`).size <
          profileKeysByUserAgentId.get(userAgentId).size,
      );
      const optionalReferences: Record<string, IOptionalReferences> = {};
      for (const userAgentId of optionalUserAgentIds) {
        const present = profileKeysBySignatureAndUserAgentId.get(
          `${checkSignature}\n${userAgentId}`,
        );
        const profileKeys = [...profileKeysByUserAgentId.get(userAgentId)];
        optionalReferences[userAgentId] = {
          present: profileKeys.filter(x => present.has(x)),
          absent: profileKeys.filter(x => !present.has(x)),
        };
      }
      const groupId = `${checkType}:${userAgentIds.join(':')}|${referencesKey(optionalReferences)}`;
      groupsById[groupId] ??= {
        userAgentIds,
        optionalUserAgentIds,
        optionalReferences,
        checkType,
        checkSignatures: [],
      };
      groupsById[groupId].checkSignatures.push(checkSignature);
    }

    if (universalCheckSignatures.size) {
      const universalCheckSignaturesByCheckType = Array.from(universalCheckSignatures).reduce(
        (byCheckType, checkSignature) => {
          const probe = probesByCheckSignature[checkSignature];
          const checkType = probe.check.type;
          byCheckType[checkType] = byCheckType[checkType] || [];
          byCheckType[checkType].push(checkSignature);
          return byCheckType;
        },
        {},
      );
      for (const checkType of Object.keys(universalCheckSignaturesByCheckType)) {
        const checkSignatures = universalCheckSignaturesByCheckType[checkType];
        if (checkSignatures.length) {
          groupsById[`${checkType}:universal`] = {
            userAgentIds: [],
            optionalUserAgentIds: [],
            optionalReferences: {},
            checkType: checkType as ICheckType,
            checkSignatures: Array.from(universalCheckSignatures),
          };
        }
      }
    }

    // reorganize groups that aren't cleanly organized by browser group
    for (const groupId of Object.keys(groupsById)) {
      const group = groupsById[groupId];
      const groupingDetails = extractBrowserGroupings(group.userAgentIds);
      const isBucketed = groupingDetails.every(x => x[0].includes('AllProfiled'));
      if (isBucketed || group.userAgentIds.length <= 1) continue;
      for (const userAgentId of group.userAgentIds) {
        const checkType = group.checkType;
        const references = group.optionalReferences[userAgentId];
        const optionalReferences = references ? { [userAgentId]: references } : {};
        for (const checkSignature of group.checkSignatures) {
          const newGroupId = `${checkType}:${userAgentId}|${referencesKey(optionalReferences)}`;
          groupsById[newGroupId] = groupsById[newGroupId] || {
            userAgentIds: [userAgentId],
            optionalUserAgentIds: references ? [userAgentId] : [],
            optionalReferences,
            checkType,
            checkSignatures: [],
          };
          groupsById[newGroupId].checkSignatures.push(checkSignature);
        }
      }
      delete groupsById[groupId];
    }

    // sort groups
    const sortedGroups = Object.values(groupsById).sort((a, b) => {
      if (a.userAgentIds.length === 1 && b.userAgentIds.length > 1) {
        return 1;
      }
      if (a.userAgentIds.length > 1 && b.userAgentIds.length === 1) {
        return -1;
      }
      return b.checkSignatures.length - a.checkSignatures.length;
    });

    // convert groups into probes
    for (const group of sortedGroups) {
      const groupingDetails = extractBrowserGroupings(group.userAgentIds);
      const probes = group.checkSignatures.map(id => probesByCheckSignature[id]);
      const probeBucket = ProbeBucket.create(
        this.layer,
        probes,
        group.userAgentIds,
        meta.matcher,
        meta.scorer,
        group.optionalUserAgentIds,
      );
      probeBucket.optionalReferences = group.optionalReferences;

      // Different values in all references still require that the check exists.
      for (const user of group.optionalUserAgentIds) {
        const absent = [...new Set(probes.map(p => p.check.id))].filter(
          id =>
            profilesByCheckId.get(JSON.stringify([user, id]))?.size <
            profileKeysByUserAgentId.get(user).size,
        );
        if (absent.length) probeBucket.absentCheckIds[user] = absent;
      }
      this.probeBuckets.push(probeBucket);
      this.probeBucketCount += 1;
      this.probeCount += group.checkSignatures.length;

      if (groupingDetails.every(x => x[0].includes('AllProfiled'))) {
        this.bucketedCheckCount += group.checkSignatures.length;
        this.bucketedProbeCount += 1;
      }
    }
  }
}

function referencesKey(optionalReferences: Record<string, IOptionalReferences>): string {
  return Object.entries(optionalReferences)
    .map(([userAgentId, { present }]) => `${userAgentId}=${present.join(',')}`)
    .join(':');
}

// TYPES //////

type Constructable<T> = new (...args: any[]) => T;

export interface IProbeBucketMeta {
  layerKey?: string;
  layerName: string;
  description?: string;
  matcher: Constructable<BaseMatcher>;
  scorer: Constructable<BaseScorer>;
  checks: BaseCheck[];
  // the reference profiles the checks were made from, in the order of their fromProfile index
  profiles: IBaseProfile[];
}
