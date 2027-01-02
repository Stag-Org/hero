import { trackDockerChild } from '../lib/local-tooling/DockerUtils';
import { EventEmitter } from 'events';
import Config from '@double-agent/config';
import { getDockerHost, localHostFlags, waitForDocker } from '../lib/local-tooling/DockerUtils';
test('local Docker resolves all configured origins without probing another container', () => {
  const flags = localHostFlags('main.test', getDockerHost());
  for (const name of Object.values(Config.collect.domains))
    expect(flags).toContain('--add-host=' + name + ':host-gateway');
  expect(() => localHostFlags('main.test', '')).toThrow();
});

test('startup rejects exit and timeout, then removes readiness listeners', async () => {
  const child = Object.assign(new EventEmitter(), {
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
    exitCode: null,
    signalCode: null,
    kill: vi.fn(),
  });
  const waiting = waitForDocker(child as any);
  child.emit('exit', 3);
  await expect(waiting).rejects.toThrow(/exited/);
  expect(child.stdout.listenerCount('data')).toBe(0);
  await expect(waitForDocker(child as any, 10)).rejects.toThrow(/timed out/);
  expect(child.kill).toHaveBeenCalledOnce();
});

test('one process listener serves concurrent containers and is released after the last close', () => {
  const initial = process.listenerCount('SIGTERM');
  const children = Array.from({ length: 12 }, () => new EventEmitter());
  for (const child of children) trackDockerChild(child as any, () => {});
  expect(process.listenerCount('SIGTERM')).toBe(initial + 1);
  for (const child of children) child.emit('close');
  expect(process.listenerCount('SIGTERM')).toBe(initial);
});
