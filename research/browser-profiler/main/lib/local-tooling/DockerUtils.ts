import { ChildProcess, execSync, spawn } from 'child_process';
import Config from '@double-agent/config';
import { URL } from 'url';
import * as Path from 'path';
import { navigateDevtoolsToUrl } from './ChromeUtils';

const dockerWorkingDirectory = Path.resolve(__dirname, `../../chrome-docker`);

export function buildChromeDocker(
  version: string,
  chromeUrl: string,
  chromeFolder = chromeUrl.match(/chrome_(.+)_linux.tar.gz$/)[1],
): string {
  const dockerName = `chromes-${version}`;
  console.log(chromeUrl.split('?')[0]);
  const dockerArgs = [
    `--build-arg chrome_url="${chromeUrl}"`,
    `--build-arg chrome_folder="${chromeFolder}"`,
    '-f "Dockerfile-linux"',
    `-t "${dockerName}"`,
  ];
  if (process.platform === 'darwin') {
    dockerArgs.push('--platform=linux/amd64');
  }
  const command = `docker build ${dockerArgs.join(' ')} .`;
  console.log(command.replace(/chrome_url="[^"]*"/, `chrome_url="${chromeUrl.split('?')[0]}"`));
  execSync(command, { stdio: 'inherit', cwd: dockerWorkingDirectory });
  return dockerName;
}

export function getDockerHost(): string {
  return 'host-gateway';
}
export function localHostFlags(hostname: string, gateway: string): string[] {
  const names = new Set([hostname, ...Object.values(Config.collect.domains)]);
  return [...names].map(name => {
    if (!name || !/^[a-z0-9.-]+$/i.test(name) || !/^[a-z0-9.:-]+$/i.test(gateway))
      throw new Error('Invalid Docker host mapping');
    return '--add-host=' + name + ':' + gateway;
  });
}
let counter = 0;
export async function startDockerAndLoadUrl(
  dockerName: string,
  dockerHost: string,
  url: string,
  automationType: string,
  needsLocalHost: boolean,
  chromeVersion: number,
): Promise<ChildProcess> {
  const { hostname } = new URL(url);
  // TODO should we also run this with remote-debugging-pipe, as there might be differences
  // between pipe and port debugging?
  const hasDevtools = automationType === 'devtools';
  const dockerArgs = [
    '--init',
    `--name=${dockerName}`,
    '--rm',
    '--privileged',
    '--ipc=host',
    '--shm-size="3gb"',
    '--cap-add=SYS_ADMIN',
  ];

  const chromeArgs = [
    '--allow-running-insecure-content',
    '--ignore-certificate-errors',
    '--incognito',
    '--disable-features=HttpsFirstModeIncognito',
    '--use-mock-keychain',
    `--user-data-dir=/tmp/${Date.now()}-${(counter += 1)}`,
  ];

  if (chromeVersion >= 111) {
    chromeArgs.push('--headless=new');
  } else {
    chromeArgs.push('--headless');
  }
  if (hasDevtools) {
    chromeArgs.push('--remote-debugging-address=0.0.0.0', '--remote-debugging-port=9222');
    dockerArgs.push('-p=9222:9222');
  }
  if (process.platform === 'darwin') {
    dockerArgs.push('--platform=linux/amd64');
  }
  if (needsLocalHost) {
    dockerArgs.push(...localHostFlags(hostname, dockerHost));
  }

  const urlArg = hasDevtools ? 'about:blank' : url;
  const command = `docker run ${dockerArgs.join(' ')} ${dockerName} "${chromeArgs.join(' ')}" "${urlArg}"`;

  console.log(command);
  const child = spawn(command, { shell: true, stdio: 'pipe', cwd: dockerWorkingDirectory });

  trackDockerChild(child, () => stopDocker(dockerName));
  child.stderr.setEncoding('utf8');
  child.stdout.setEncoding('utf8');
  child.stderr.pipe(process.stderr);
  child.stdout.pipe(process.stdout);

  if (hasDevtools) {
    try {
      await waitForDocker(child);
      await new Promise(resolve => setTimeout(resolve, 1e3));
      await navigateDevtoolsToUrl(url, 9222);
    } catch (error) {
      stopDocker(dockerName);
      throw error;
    }
  }

  return child;
}

const active = new Set<() => void>();
function stopAll(): void {
  for (const stop of active) {
    try {
      stop();
    } catch (error) {
      console.error(error);
    }
  }
  active.clear();
}
function terminate(): void {
  stopAll();
  process.exit(143);
}
export function trackDockerChild(child: ChildProcess, stop: () => void): void {
  if (!active.size) {
    process.once('exit', stopAll);
    process.once('SIGTERM', terminate);
  }
  active.add(stop);
  child.once('close', () => {
    active.delete(stop);
    if (active.size) return;
    process.off('exit', stopAll);
    process.off('SIGTERM', terminate);
  });
}
export function stopDocker(dockerName: string): void {
  console.log(`STOPPING ${dockerName}`);
  execSync(`docker stop ${dockerName} || true`);
}

export function waitForDocker(child: ChildProcess, timeoutMs = 30000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      finish(new Error('Docker startup timed out'));
      child.kill();
    }, timeoutMs);
    function exit(code: number | null): void {
      finish(new Error('Docker exited before readiness: ' + code));
    }
    function read(msg: string): void {
      if (msg.includes('listening')) finish();
    }
    function finish(error?: Error): void {
      clearTimeout(timer);
      child.off('error', finish);
      child.off('exit', exit);
      child.off('close', exit);
      child.stdout.off('data', read);
      child.stderr.off('data', read);
      if (error) reject(error);
      else resolve();
    }
    child.once('error', finish);
    child.once('exit', exit);
    child.once('close', exit);
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    if (child.exitCode !== null || child.signalCode !== null) exit(child.exitCode);
  });
}
