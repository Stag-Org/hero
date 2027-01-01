import { EventEmitter } from 'node:events';
import * as Fs from 'fs';
import * as Path from 'path';
import { getDataDirectory } from '../lib/dirUtils';
import { isSemverSatisfied } from '../lib/VersionUtils';
import { isPortInUse } from '../lib/utils';
import { TypedEventEmitter } from '../lib/eventUtils';

export default class UlixeeHostsConfig extends TypedEventEmitter<{ change: void }> {
  private static current?: UlixeeHostsConfig;
  public static get global(): UlixeeHostsConfig {
    const path = Path.join(getDataDirectory(), 'ulixee');
    if (this.current?.directoryPath !== path) this.current = new UlixeeHostsConfig(path);
    else if (!this.current.#watchHandle) this.current.reload();
    return this.current;
  }

  public hostByVersion: IUlixeeHostsConfig['hostByVersion'] = {};
  #watchHandle?: Fs.FSWatcher;
  #lastDiskState?: string;

  private get configPath(): string {
    return Path.join(this.directoryPath, 'hosts');
  }

  constructor(readonly directoryPath: string) {
    super();
    if (!Fs.existsSync(this.configPath)) {
      Fs.mkdirSync(this.configPath, { recursive: true });
    }

    // Version files are direct children. Watching the directory catches in-place
    // writes on Linux too, where stat polling the directory misses them.
    this.onEventListenerAdded = event => {
      if (event !== 'change' || this.#watchHandle) return;
      this.#watchHandle = Fs.watch(this.configPath, { persistent: false }, () => this.reload(true));
    };
    EventEmitter.prototype.on.call(this, 'removeListener', (event: string | symbol) => {
      if (event !== 'change' || this.listenerCount('change')) return;
      this.#watchHandle?.close();
      this.#watchHandle = undefined;
    });
    this.reload();
  }

  /**
   * Registers the Core serving a version on this machine (or removes it, with host null). A token is
   * stored with it, so clients can connect without one in code; the file is then readable only by
   * this user.
   */
  public setVersionHost(version: string, host: string | null, authToken?: string): void {
    if (!host) {
      delete this.hostByVersion[version];
    } else {
      // Ulixee Hero also stored require.resolve('@ulixee/cloud') here as cloudModulePath, so Ulixee
      // Desktop could start that Cloud again. This fork no longer uses Ulixee Cloud (see
      // docs/futures/cloud.md), so it's left out.
      this.hostByVersion[version] = {
        host,
        nodePath: process.execPath,
        ...(authToken ? { authToken } : {}),
      };
    }
    this.save(version);
  }

  public hasHosts(): boolean {
    return Object.keys(this.hostByVersion).length > 0;
  }

  public getVersionHost(version: string): string | null {
    return this.getVersionHostConfig(version)?.host ?? null;
  }

  public getVersionHostConfig(version: string): IUlixeeHostConfig | null {
    if (this.hostByVersion[version]) return this.hostByVersion[version];
    for (const [hostVersion, info] of Object.entries(this.hostByVersion)) {
      if (isSemverSatisfied(version, hostVersion)) {
        return info;
      }
    }
    return null;
  }

  public async checkLocalVersionHost(version: string, host: string | null): Promise<string | null> {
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
    const hosts: typeof this.hostByVersion = {};

    for (const file of Fs.readdirSync(this.configPath)) {
      if (file.endsWith('.json')) {
        const versionPath = Path.join(this.configPath, file);
        const version = file.replace('.json', '');
        try {
          hosts[version] = JSON.parse(Fs.readFileSync(versionPath, 'utf8'));
        } catch {}
      }
    }

    const diskState = JSON.stringify(hosts);
    if (this.#lastDiskState === diskState) return;
    this.#lastDiskState = diskState;
    this.hostByVersion = hosts;
    if (checkForChange && prev !== diskState) {
      this.emit('change');
    }
  }

  private save(version: string): void {
    this.#lastDiskState = undefined;
    const versionPath = Path.join(this.configPath, `${version}.json`);
    const host = this.hostByVersion[version];
    if (!host) {
      try {
        Fs.unlinkSync(versionPath);
      } catch {}
    } else if (host.authToken) {
      // the token lets any process that reads it drive this user's Core
      Fs.writeFileSync(versionPath, JSON.stringify(host), { mode: 0o600 });
      Fs.chmodSync(versionPath, 0o600);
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
  /** The token the Core's CoreServer requires (written by `hero-core start`). */
  authToken?: string;
}
