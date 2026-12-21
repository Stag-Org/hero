import buildAssignment from '../lib/buildAssignment';

test('an assignment writes its browser and system versions with dots (#233)', () => {
  const assignment = buildAssignment('a', 0, 'mac-os-14-1--chrome-120-0');
  expect(assignment.browserMeta.browserVersion).toBe('120.0');
  expect(assignment.browserMeta.operatingSystemVersion).toBe('14.1');
});
