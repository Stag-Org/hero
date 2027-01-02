import '@stag-org/commons/lib/SourceMapSupport';
import * as Fs from 'fs';
import * as Path from 'path';
import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
import {
  UserAgentToTestPickType,
  IUserAgentToTestPickType,
} from '@double-agent/config/interfaces/IUserAgentToTest';
import { extractProfilePathsMap, importProfile } from '@double-agent/config/lib/ProfileUtils';
import getAllPlugins from './lib/getAllPlugins';
import Plugin, { IResultFlag } from './lib/Plugin';
import Probe from './lib/Probe';
import ProbeBucket from './lib/ProbeBucket';
import Layer from './lib/Layer';

interface IResult {
  sessionKey?: string;
  missingData?: boolean;
  userAgentId: string;
  flags: IResultFlag[];
}

interface IResultsMap {
  byUserAgentId: {
    [userAgentId: string]: IResultFlag[];
  };
  byPickType: {
    // @ts-ignore
    [UserAgentToTestPickType.popular]: IResult[];
    // @ts-ignore
    [UserAgentToTestPickType.random]: IResult[];
  };
}

export default class Analyze {
  public plugins: Plugin[] = [];

  // per user agent, the plugins it couldn't be scored on: no collected data, or no probes for it (#217)
  public readonly notCollected: Record<string, string[]> = {};
  public readonly incompleteByUserAgentId: { [userAgentId: string]: string[] } = {};

  private readonly probesDataDir: string;
  private readonly profileCountOverTime: number;
  private resultsMap: IResultsMap = {
    byUserAgentId: {},
    byPickType: {
      [UserAgentToTestPickType.popular]: [],
      [UserAgentToTestPickType.random]: [],
    },
  };

  constructor(profileCountOverTime: number, probesDataDir: string) {
    this.profileCountOverTime = profileCountOverTime;
    this.probesDataDir = probesDataDir;
    this.plugins = loadAllPlugins(this.probesDataDir);
  }

  public addIndividual(individualsDir: string, userAgentId: string): IResultFlag[] {
    this.resultsMap.byUserAgentId[userAgentId] = [];
    const incomplete: string[] = [];
    this.incompleteByUserAgentId[userAgentId] = incomplete;
    const profileDir = Path.join(individualsDir, userAgentId, 'raw-data');
    const profilePathsMap = Fs.existsSync(profileDir)
      ? extractProfilePathsMap(profileDir, userAgentId)
      : {};
    const file = Path.join(individualsDir, userAgentId, 'assignment.json');
    const assigned = Fs.existsSync(file)
      ? JSON.parse(Fs.readFileSync(file, 'utf8')).pagesByPlugin
      : null;
    const notCollected = (this.notCollected[userAgentId] = [] as string[]);

    for (const plugin of this.plugins) {
      if (!plugin.runIndividual) continue;
      if (assigned && !Object.prototype.hasOwnProperty.call(assigned, plugin.id)) {
        notCollected.push(plugin.id);
        continue;
      }
      const profilePath = profilePathsMap[plugin.id]?.[userAgentId];
      // no data, or nothing to score it against: the plugin didn't pass, it wasn't scored
      if (!profilePath || !plugin.hasProbesFor(userAgentId)) {
        console.log(`${userAgentId} IS MISSING ${plugin.id} ${profilePath ? 'probes' : 'data'}`);
        incomplete.push(plugin.id);
        continue;
      }

      const profile = importProfile<IBaseProfile>(profilePath, userAgentId);
      if (!plugin.isMeasured(profile)) {
        console.log(`${userAgentId} HAS PARTIAL ${plugin.id} data`);
        incomplete.push(plugin.id);
        continue;
      }

      const flags = plugin.runIndividual(profile);
      for (const flag of flags) this.resultsMap.byUserAgentId[userAgentId].push(flag);
    }

    return this.resultsMap.byUserAgentId[userAgentId];
  }

  public addOverTime(sessionsDir: string, pickType: IUserAgentToTestPickType): IResult[] {
    const plugins = loadAllPlugins(this.probesDataDir);
    if (!Fs.existsSync(sessionsDir)) {
      this.resultsMap.byPickType[pickType]=[];
      return [];
    }
    const sessions = Fs.readdirSync(sessionsDir, { withFileTypes: true })
      .filter(
        x => x.isDirectory() && x.name.startsWith(pickType + '-') && /^[a-z]+-\d+:.+$/.test(x.name),
      )
      .map(x => x.name)
      .sort()
      .map(sessionKey => {
        const userAgentId = sessionKey.slice(sessionKey.indexOf(':') + 1);
        const profileDir = Path.join(sessionsDir, sessionKey, 'raw-data');
        const paths = Fs.existsSync(profileDir)
          ? extractProfilePathsMap(profileDir, userAgentId)
          : {};
        return { sessionKey, userAgentId, paths };
      });
    // every session's profiles first: a session is judged against all the others
    const overTimePlugins = plugins.filter(p => p.runOverTime);
    const profilesByPluginId = new Map(
      overTimePlugins.map(plugin => {
        const profiles = new Map<string, IBaseProfile>();
        for (const { sessionKey, userAgentId, paths } of sessions) {
          const path = paths[plugin.id]?.[userAgentId];
          if (path) profiles.set(sessionKey, importProfile<IBaseProfile>(path, userAgentId));
        }
        return [plugin.id, profiles];
      }),
    );
    const results:IResult[] = [];
    for (const { sessionKey, userAgentId } of sessions) {
      const flags: IResultFlag[] = [];
      let missingData = true;
      for (const plugin of overTimePlugins) {
        const profiles = profilesByPluginId.get(plugin.id);
        const profile = profiles.get(sessionKey);
        if (!profile) continue;
        for (const flag of plugin.runOverTime(profile, [...profiles.values()])) flags.push(flag);
        missingData = false;
      }
      results.push({ sessionKey, userAgentId, flags, missingData });
    }

    // Publish only a complete pass. A failed import can be retried without partial rows.
    this.resultsMap.byPickType[pickType]=results;
    return results;
  }

  public generateTestResults(): IAnalyzeScore {
    const humanScoreMap: IAnalyzeScore = {
      total: {
        [UserAgentToTestPickType.popular]: 100,
        [UserAgentToTestPickType.random]: 100,
      },
      individualByUserAgentId: {},
      incompleteByUserAgentId: {},
      sessionsByPickType: {
        [UserAgentToTestPickType.popular]: [],
        [UserAgentToTestPickType.random]: [],
      },
    };

    for (const userAgentId of Object.keys(this.resultsMap.byUserAgentId)) {
      const humanScore = this.resultsMap.byUserAgentId[userAgentId].reduce((score, flag) => {
        return Math.min(score, flag.humanScore);
      }, 100);
      const incomplete = this.incompleteByUserAgentId[userAgentId] ?? [];
      // a user agent missing a plugin's data or probes has no score: 100 would read as a pass
      humanScoreMap.individualByUserAgentId[userAgentId] = incomplete.length ? null : humanScore;
      if (incomplete.length) humanScoreMap.incompleteByUserAgentId[userAgentId] = incomplete;
    }

    const pickTypes = [UserAgentToTestPickType.popular, UserAgentToTestPickType.random];
    for (const pickType of pickTypes) {
      const sessionDetails: ISessionScore[] = [];
      for (const sessionResult of this.resultsMap.byPickType[pickType]) {
        const { userAgentId, flags } = sessionResult;
        const humanScoreIndividual = humanScoreMap.individualByUserAgentId[userAgentId] ?? null;
        const humanScoreOverTime = sessionResult.missingData
          ? null
          : flags.reduce((score, flag) => Math.min(score, flag.humanScore), 100);
        let humanScoreTotal: number | null = null;
        if (
          humanScoreOverTime !== null &&
          humanScoreIndividual !== null &&
          humanScoreIndividual !== undefined
        ) {
          // the lower of the two, like the scores it is made of: individual + overTime / 2 was never below the
          // individual score, so failed over-time checks never lowered a session's total (#228)
          humanScoreTotal = Math.min(humanScoreIndividual, humanScoreOverTime);
          if (humanScoreTotal > 100) humanScoreTotal = 100;
          if (humanScoreTotal < 0) humanScoreTotal = 0;
        }
        sessionDetails.push({
          userAgentId,
          humanScore: {
            individual: humanScoreIndividual,
            overTime: humanScoreOverTime,
            total: humanScoreTotal,
          },
        });
      }
      humanScoreMap.sessionsByPickType[pickType] = sessionDetails;
      const totals = sessionDetails.map(x => x.humanScore.total);
      humanScoreMap.total[pickType] = !totals.length || totals.includes(null)
        ? null
        : totals.reduce((a, b) => Math.min(a, b), 100);
    }

    console.log('humanScoreMap: ', humanScoreMap);

    return humanScoreMap;
  }
}

// HELPERS

function loadAllPlugins(probesDataDir: string): Plugin[] {
  const plugins = getAllPlugins();
  for (const plugin of plugins) {
    const layersPath = Path.join(probesDataDir, 'layers.json');
    const probesPath = Path.join(probesDataDir, 'probes', `${plugin.id}.json`);
    const probeBucketsPath = Path.join(probesDataDir, 'probe-buckets', `${plugin.id}.json`);

    const probesById: { [id: string]: Probe } = {};
    const probeObjs = JSON.parse(Fs.readFileSync(probesPath, 'utf-8'));
    probeObjs.forEach(probeObj => {
      probesById[probeObj.id] = Probe.load(probeObj, plugin.id);
    });

    const probeBucketObjs = JSON.parse(Fs.readFileSync(probeBucketsPath, 'utf-8'));
    plugin.probeBuckets = probeBucketObjs.map(obj => {
      return ProbeBucket.load(obj, probesById);
    });

    const layerObjs = JSON.parse(Fs.readFileSync(layersPath, 'utf-8')).filter(
      x => x.pluginId === plugin.id,
    );
    plugin.layers = layerObjs.map(obj => Layer.load(obj));
  }
  return plugins;
}

export interface IAnalyzeScore {
  // Null when there are no sessions or a session is incomplete.
  total: {
    [UserAgentToTestPickType.popular]: number | null;
    [UserAgentToTestPickType.random]: number | null;
  };
  // null: incomplete
  individualByUserAgentId: { [userAgentId: string]: number | null };
  // the plugins each incomplete user agent has no data or no probes for
  incompleteByUserAgentId: { [userAgentId: string]: string[] };
  sessionsByPickType: {
    [UserAgentToTestPickType.popular]: ISessionScore[];
    [UserAgentToTestPickType.random]: ISessionScore[];
  };
}
export interface ISessionScore {
  userAgentId: string;
  humanScore: {
    individual: number | null;
    overTime: number | null;
    total: number | null;
  };
}
