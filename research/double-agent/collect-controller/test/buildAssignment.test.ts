import Config from '@double-agent/config';
import buildAllAssignments from '../lib/buildAllAssignments';
import buildAssignment from '../lib/buildAssignment';

test('an assignment writes its browser and system versions with dots (#233)', () => {
  const assignment = buildAssignment('a', 0, 'mac-os-14-1--chrome-120-0');
  expect(assignment.browserMeta.browserVersion).toBe('120.0');
  expect(assignment.browserMeta.operatingSystemVersion).toBe('14.1');
});

test('over-time assignments honor relative weights and exclude zeros',async()=>{
 const entries=[0,1,9].map((n)=>({pickTypes:['popular'],usagePercent:{popular:n,random:0},operatingSystemId:'mac-os-14',browserId:'chrome-'+(120+n),string:String(n)}));
 const before=Config.collect.overTimeSessionCount;
 try{
  Config.collect.overTimeSessionCount=10;
  const result=(await buildAllAssignments(entries as any)).slice(entries.length);
  expect(result.map(x=>x.usagePercent).sort()).toEqual([1,9,9,9,9,9,9,9,9,9]);
  expect(await buildAllAssignments(entries.slice(0,1) as any)).toHaveLength(1);
 }finally{Config.collect.overTimeSessionCount=before}
});
