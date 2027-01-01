import { IFileList, IFile } from '../../base/interfaces/official';
import { IFileListProperties } from '../../base/official-klasses/FileList';
export declare const { getState, setState }: {
    getState: (instance: IFileList) => IFileListProperties;
    setState: (instance: IFileList, properties: Partial<IFileListProperties>) => void;
};
declare const FileListBaseClass: {
    new (): {
        [index: number]: IFile;
        get length(): Promise<number>;
        item(index: number): IFile;
        then<TResult1 = IFileList, TResult2 = never>(onfulfilled?: ((value: IFileList) => (PromiseLike<TResult1> | TResult1)) | undefined | null, onrejected?: ((reason: any) => (PromiseLike<TResult2> | TResult2)) | undefined | null): Promise<TResult1 | TResult2>;
        [Symbol.iterator](): Iterator<IFile>;
    };
};
export default class FileList extends FileListBaseClass implements IFileList {
    item(index: number): IFile;
}
export {};
