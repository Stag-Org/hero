import { IMediaList } from '../../base/interfaces/official';
import { IMediaListProperties } from '../../base/official-klasses/MediaList';
export declare const { getState, setState }: {
    getState: (instance: IMediaList) => IMediaListProperties;
    setState: (instance: IMediaList, properties: Partial<IMediaListProperties>) => void;
};
declare const MediaListBaseClass: {
    new (): {
        [index: number]: Promise<string | null>;
        get length(): Promise<number>;
        appendMedium(medium: string): Promise<void>;
        deleteMedium(medium: string): Promise<void>;
        item(index: number): Promise<string | null>;
        then<TResult1 = IMediaList, TResult2 = never>(onfulfilled?: ((value: IMediaList) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        [Symbol.iterator](): Iterator<string>;
    };
};
export default class MediaList extends MediaListBaseClass implements IMediaList {
}
export {};
