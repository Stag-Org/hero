import { IAudioTrack } from '../../base/interfaces/official';
import { IAudioTrackProperties } from '../../base/official-klasses/AudioTrack';
export declare const { getState, setState }: {
    getState: (instance: IAudioTrack) => IAudioTrackProperties;
    setState: (instance: IAudioTrack, properties: Partial<IAudioTrackProperties>) => void;
};
declare const AudioTrackBaseClass: {
    new (): {
        get enabled(): Promise<boolean>;
        get id(): Promise<string>;
        get kind(): Promise<string>;
        get label(): Promise<string>;
        get language(): Promise<string>;
    };
};
export default class AudioTrack extends AudioTrackBaseClass implements IAudioTrack {
}
export {};
