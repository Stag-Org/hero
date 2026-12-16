import * as Fs from 'fs';
import * as Path from 'path';
import { getDataDirectory } from '../lib/dirUtils';
import { isSemverSatisfied } from '../lib/VersionUtils';
import { isPortInUse } from '../lib/utils';
import { TypedEventEmitter } from '../lib/eventUtils';

export default class UlixeeHostsConfig extends TypedEventEmitter<{ change: void }> {
  public static get global(): UlixeeHostsConfig {
    return new UlixeeHostsConfig(Path.join(getDataDirectory(), 'ulixee'));
  }

  public hostByVersion: IUlixeeHostsConfig['hostByVersion'] = {};
  #watchHandle?: Fs.FSWatcher;

  private get configPath(): string {
    return Path.join(this.directoryPath, 'hosts');
  }

  constructor(readonly directoryPath: string) {
    super();
    if (!Fs.existsSync(this.configPath)) {
      Fs.mkdirSync(this.configPath, { recursive: true });
    }

    // not supported on linux!
    this.onEventListenerAdded = event => {
      if (event !== 'change') return;
      if (process.platform === 'win32' || process.platform === 'darwin') {
        this.#watchHandle = Fs.watch(
          this.configPath,
          { recursive: true, persistent: false },
          this.reload.bind(this, true),
        );
      } else {
        Fs.watchFile(this.configPath, { persistent: false }, this.reload.bind(this, true));
      }
    };
    this.reload();
  }

  public setVersionHost(version: string, host: string | null): void {
    if (!host) {
      delete this.hostByVersion[version];
    } else {
      // Ulixee Hero also stored require.resolve('@ulixee/cloud') here as cloudModulePath, so Ulixee
      // Desktop could start that Cloud again. This fork no longer uses Ulixee Cloud (see
      // docs/futures/cloud.md), so it's left out.
      this.hostByVersion[version] = {
        host,
        nodePath: process.execPath,
      };
    }
    this.save(version);
  }

  public hasHosts(): boolean {
    return Object.keys(this.hostByVersion).length > 0;
  }

  public getVersionHost(version: string): string | null {
    if (this.hostByVersion[version]) return this.hostByVersion[version].host;
    for (const [hostVersion, info] of Object.entries(this.hostByVersion)) {
      if (isSemverSatisfied(version, hostVersion)) {
        return info.host;
      }
    }
    return null;
  }

  public async checkLocalVersionHost(
    version: string,
    host: string | null,
  ): Promise<string | null> {
    if (!host?.startsWith('localhost')) return host;

    if (host?.startsWith('localhost')) {
      if (!(await isPortInUse(host.slice(host.lastIndexOf(':') + 1)))) {
        this.setVersionHost(version, null);
        return null;
      }
    }
    return host;
  }

  private reload(checkForChange = false): void {
    const prev = checkForChange ? JSON.stringify(this.hostByVersion) : '';
    this.hostByVersion = {};

    for (const file of Fs.readdirSync(this.configPath)) {
      if (file.endsWith('.json')) {
        const versionPath = Path.join(this.configPath, file);
        const version = file.replace('.json', '');
        try {
          this.hostByVersion[version] = JSON.parse(Fs.readFileSync(versionPath, 'utf8'));
        } catch {}
      }
    }

    if (checkForChange && prev !== JSON.stringify(this.hostByVersion)) {
      this.emit('change');
    }
  }

  private save(version: string): void {
    const versionPath = Path.join(this.configPath, `${version}.json`);
    const host = this.hostByVersion[version];
    if (!host) {
      try {
        Fs.unlinkSync(versionPath);
      } catch (err) {}
    } else {
      Fs.writeFileSync(versionPath, JSON.stringify(host));
    }
  }
}

export interface IUlixeeHostsConfig {
  hostByVersion: {
    [version: string]: IUlixeeHostConfig;
  };
}

export interface IUlixeeHostConfig {
  host: string;
  nodePath: string;
  /** Written by Ulixee Hero and Ulixee Cloud only; this fork doesn't set it. */
  cloudModulePath?: string;
}
