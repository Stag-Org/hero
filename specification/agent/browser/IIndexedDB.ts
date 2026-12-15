export interface IIndexedDB {
  name: string;
  version: number;
  objectStores: IObjectStore[];
  // null until the stores' records are read
  data: { [storeName: string]: IJsonString[] } | null;
}

type IJsonString = string;

export interface IObjectStore {
  name: string;
  // null: the store uses out-of-line keys
  keyPath: string | string[] | null;
  autoIncrement: boolean;
  indexes: IObjectStoreIndex[];
}

export interface IObjectStoreIndex {
  name: string;
  keyPath: string | string[] | null;
  unique: boolean;
  multiEntry: boolean;
}
