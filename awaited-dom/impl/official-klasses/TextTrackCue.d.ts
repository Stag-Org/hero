import { ITextTrackCue, ITextTrack } from '../../base/interfaces/official';
import { ITextTrackCueProperties } from '../../base/official-klasses/TextTrackCue';
export declare const { getState, setState }: {
    getState: (instance: ITextTrackCue) => ITextTrackCueProperties;
    setState: (instance: ITextTrackCue, properties: Partial<ITextTrackCueProperties>) => void;
};
declare const TextTrackCueBaseClass: {
    new (): {
        get endTime(): Promise<number>;
        get id(): Promise<string>;
        get pauseOnExit(): Promise<boolean>;
        get startTime(): Promise<number>;
        get track(): ITextTrack;
    };
};
export default class TextTrackCue extends TextTrackCueBaseClass implements ITextTrackCue {
    get track(): ITextTrack;
}
export {};
