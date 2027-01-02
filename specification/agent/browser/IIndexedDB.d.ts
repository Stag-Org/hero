export interface IIndexedDB {
    name: string;
    version: number;
    objectStores: IObjectStore[];
    data: {
        [storeName: string]: IJsonString[];
    } | null;
}
type IJsonString = string;
export interface IObjectStore {
    name: string;
    keyPath: string | string[] | null;
    autoIncrement: boolean;
    keyGeneratorValue?: number;
    indexes: IObjectStoreIndex[];
}
export interface IObjectStoreIndex {
    name: string;
    keyPath: string | string[] | null;
    unique: boolean;
    multiEntry: boolean;
}
export {};
