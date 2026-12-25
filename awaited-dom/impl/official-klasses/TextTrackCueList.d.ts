import { ITextTrackCueList, ITextTrackCue } from '../../base/interfaces/official';
import { ITextTrackCueListProperties } from '../../base/official-klasses/TextTrackCueList';
export declare const { getState, setState }: {
    getState: (instance: ITextTrackCueList) => ITextTrackCueListProperties;
    setState: (instance: ITextTrackCueList, properties: Partial<ITextTrackCueListProperties>) => void;
};
declare const TextTrackCueListBaseClass: {
    new (): {
        get length(): Promise<number>;
        getCueById(id: string): ITextTrackCue;
        then<TResult1 = ITextTrackCueList, TResult2 = never>(onfulfilled?: ((value: ITextTrackCueList) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        [Symbol.iterator](): Iterator<ITextTrackCue>;
    };
};
export default class TextTrackCueList extends TextTrackCueListBaseClass implements ITextTrackCueList {
    getCueById(id: string): ITextTrackCue;
}
export {};
