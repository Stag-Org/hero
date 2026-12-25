import { IVideoTrackList, IVideoTrack } from '../../base/interfaces/official';
import { IVideoTrackListProperties } from '../../base/official-klasses/VideoTrackList';
export declare const { getState, setState }: {
    getState: (instance: IVideoTrackList) => IVideoTrackListProperties;
    setState: (instance: IVideoTrackList, properties: Partial<IVideoTrackListProperties>) => void;
};
declare const VideoTrackListBaseClass: {
    new (): {
        get length(): Promise<number>;
        get selectedIndex(): Promise<number>;
        getTrackById(id: string): IVideoTrack;
        then<TResult1 = IVideoTrackList, TResult2 = never>(onfulfilled?: ((value: IVideoTrackList) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        [Symbol.iterator](): Iterator<IVideoTrack>;
    };
};
export default class VideoTrackList extends VideoTrackListBaseClass implements IVideoTrackList {
    getTrackById(id: string): IVideoTrack;
}
export {};
