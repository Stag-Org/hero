import { IVideoTrack } from '../../base/interfaces/official';
import { IVideoTrackProperties } from '../../base/official-klasses/VideoTrack';
export declare const { getState, setState }: {
    getState: (instance: IVideoTrack) => IVideoTrackProperties;
    setState: (instance: IVideoTrack, properties: Partial<IVideoTrackProperties>) => void;
};
declare const VideoTrackBaseClass: {
    new (): {
        get id(): Promise<string>;
        get kind(): Promise<string>;
        get label(): Promise<string>;
        get language(): Promise<string>;
        get selected(): Promise<boolean>;
    };
};
export default class VideoTrack extends VideoTrackBaseClass implements IVideoTrack {
}
export {};
