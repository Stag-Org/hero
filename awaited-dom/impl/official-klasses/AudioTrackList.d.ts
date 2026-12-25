import { IAudioTrackList, IAudioTrack } from '../../base/interfaces/official';
import { IAudioTrackListProperties } from '../../base/official-klasses/AudioTrackList';
export declare const { getState, setState }: {
    getState: (instance: IAudioTrackList) => IAudioTrackListProperties;
    setState: (instance: IAudioTrackList, properties: Partial<IAudioTrackListProperties>) => void;
};
declare const AudioTrackListBaseClass: {
    new (): {
        get length(): Promise<number>;
        getTrackById(id: string): IAudioTrack;
        then<TResult1 = IAudioTrackList, TResult2 = never>(onfulfilled?: ((value: IAudioTrackList) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        [Symbol.iterator](): Iterator<IAudioTrack>;
    };
};
export default class AudioTrackList extends AudioTrackListBaseClass implements IAudioTrackList {
    getTrackById(id: string): IAudioTrack;
}
export {};
