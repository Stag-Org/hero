import Config from '@double-agent/config';
import { getDockerHost, localHostFlags } from '../lib/local-tooling/DockerUtils';
test('local Docker resolves all configured origins without probing another container', () => {
  const flags = localHostFlags('main.test', getDockerHost());
  for (const name of Object.values(Config.collect.domains))
    expect(flags).toContain('--add-host=' + name + ':host-gateway');
  expect(() => localHostFlags('main.test', '')).toThrow();
});
