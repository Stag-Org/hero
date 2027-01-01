import IUserAgentToTest, {
  IUserAgentToTestPickType,
  UserAgentToTestPickType,
} from '@double-agent/config/interfaces/IUserAgentToTest';
import Config, { createUserAgentIdFromIds } from '@double-agent/config';
import buildAssignment from './buildAssignment';
import IAssignment, { AssignmentType } from '../interfaces/IAssignment';

export default async function buildAllAssignments(
  userAgentsToTest: IUserAgentToTest[],
): Promise<IAssignment[]> {
  const assignments: IAssignment[] = [];

  for (const userAgentToTest of userAgentsToTest) {
    const userAgentString = userAgentToTest.string;
    const id = createUserAgentIdFromIds(
      userAgentToTest.operatingSystemId,
      userAgentToTest.browserId,
    );
    const type = AssignmentType.Individual;
    assignments.push(buildAssignment(id, assignments.length, id, type, userAgentString, null));
  }

  assignments.push(
    ...buildAssignmentsOverTime(
      userAgentsToTest,
      UserAgentToTestPickType.popular,
      assignments.length,
    ),
  );
  assignments.push(
    ...buildAssignmentsOverTime(
      userAgentsToTest,
      UserAgentToTestPickType.random,
      assignments.length,
    ),
  );

  return assignments;
}

// HELPERS //////////////////

function buildAssignmentsOverTime(
  userAgentsToTest: IUserAgentToTest[],
  pickType: IUserAgentToTestPickType,
  assignmentCount: number,
): IAssignment[] {
  const type = AssignmentType.OverTime;
  const assignments: IAssignment[] = [];
  const candidates = userAgentsToTest
    .filter(x=>x.pickTypes.includes(pickType))
    .map(agent=>({agent, weight:agent.usagePercent[pickType], credit:0}))
    .filter(x=>Number.isFinite(x.weight) && x.weight>0);
  if (!candidates.length) return [];
  const total = candidates.reduce((sum,x)=>sum+x.weight,0);

  // Smooth weighted round robin avoids bias when the configured weights do not sum to 100.
  while (assignments.length < Config.collect.overTimeSessionCount) {
    let selected = candidates[0];
    for (const candidate of candidates) {
      candidate.credit += candidate.weight;
      if (candidate.credit > selected.credit) selected = candidate;
    }
    selected.credit -= total;
    const userAgentToTest=selected.agent;
    const userAgentString=userAgentToTest.string;
    const userAgentId=createUserAgentIdFromIds(userAgentToTest.operatingSystemId,userAgentToTest.browserId);
    assignments.push(
      buildAssignment(
        createOverTimeSessionKey(pickType, assignments.length, userAgentId),
        assignmentCount + assignments.length,
        userAgentId,
        type,
        userAgentString,
        pickType,
        userAgentToTest.usagePercent[pickType],
      ),
    );
  }

  return assignments;
}

export function createOverTimeSessionKey(
  pickType: IUserAgentToTestPickType,
  indexPos: number,
  userAgentId: string,
): string {
  return `${pickType}-${indexPos.toString().padStart(2, '0')}:${userAgentId}`;
}

export function extractMetaFromOverTimeSessionKey(sessionKey: string): {
  pickType: IUserAgentToTestPickType;
  indexPos: number;
  userAgentId: string;
} {
  // this function is used in ScraperReport
  const [pickType, indexPos, userAgentId] = sessionKey.match(/^([a-z]+)-([0-9]+):(.+)$/).slice(1);
  return {
    pickType: pickType as IUserAgentToTestPickType,
    indexPos: Number(indexPos),
    userAgentId,
  };
}
