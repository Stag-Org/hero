import StringArrayCheck from '@double-agent/analyze/lib/checks/StringArrayCheck';
import StringCheck from '@double-agent/analyze/lib/checks/StringCheck';
import ICodecProfile from '@double-agent/collect-browser-codecs/interfaces/IProfile';

enum CodecType {
  audio = 'audio',
  video = 'video',
}

// what the page saves for a query that didn't answer in time: no value, so not one to expect
export const timedOut = 'timeout';

export default class CheckGenerator {
  private readonly profile: ICodecProfile;
  private readonly checksByType = {
    [CodecType.audio]: [] as StringArrayCheck[],
    [CodecType.video]: [] as StringArrayCheck[],
  };

  constructor(profile: ICodecProfile) {
    this.profile = profile;
    this.extractChecks();
  }

  public get audioChecks(): StringArrayCheck[] {
    return this.checksByType[CodecType.audio];
  }

  public get videoChecks(): StringArrayCheck[] {
    return this.checksByType[CodecType.video];
  }

  // MediaCapabilities, WebCodecs and EME: one check per configuration, so a value that differs from the
  // reference's is flagged. Older references don't have them, and then no probe expects them.
  public readonly mediaChecks: StringCheck[] = [];

  // if (checksById[check.id]) throw new Error(`check already exists: ${check.id}`);

  private extractChecks(): void {
    const { userAgentId } = this.profile;

    for (const codecType of [CodecType.audio, CodecType.video]) {
      for (const entryKey of ['probablyPlays', 'maybePlays', 'recordingFormats']) {
        const rawCodecs = this.profile.data[`${codecType}Support`][entryKey];
        const path = `${codecType}Support.${entryKey}`;
        for (const codec of rawCodecs) {
          const check = new StringArrayCheck({ userAgentId }, { path }, codec);
          this.checksByType[codecType].push(check);
        }
      }
    }

    for (const codecType of [CodecType.audio, CodecType.video]) {
      const titleizedCodecsType = codecType.charAt(0).toUpperCase() + codecType.slice(1);
      const path = `webRtc${titleizedCodecsType}Codecs`;
      const rawCodecs = this.profile.data[path];
      const codecs: string[] = Array.from(
        new Set(
          rawCodecs.map(codec => {
            return `${codec.clockRate}-${codec.mimeType ?? (codec as any).name}`;
          }),
        ),
      );
      for (const codec of codecs) {
        const check = new StringArrayCheck({ userAgentId }, { path }, codec);
        this.checksByType[codecType].push(check);
      }
    }

    const { mediaCapabilities, webCodecs, keySystems } = this.profile.data;
    this.addMediaChecks('mediaCapabilities', mediaCapabilities);
    this.addMediaChecks('webCodecs', webCodecs);
    this.addMediaChecks('keySystems', keySystems);
  }

  private addMediaChecks(path: string, value: unknown): void {
    if (value === undefined || value === null || value === timedOut) return;
    if (typeof value === 'object') {
      for (const [key, child] of Object.entries(value))
        this.addMediaChecks(`${path}.${key}`, child);
      return;
    }
    this.mediaChecks.push(
      new StringCheck({ userAgentId: this.profile.userAgentId }, { path }, String(value)),
    );
  }
}
