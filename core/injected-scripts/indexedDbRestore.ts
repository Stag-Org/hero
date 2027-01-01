import type { IIndexedDB } from '@stag-org/unblocked-specification/agent/browser/IIndexedDB';

async function restoreIndexedDb(restoreDBs: IIndexedDB[]): Promise<void> {
  if (!restoreDBs || !restoreDBs.length) return;

  await Promise.all(
    restoreDBs.map(restoreDB => {
      return new Promise<void>((resolve, reject) => {
        const openDBRequest = indexedDB.open(restoreDB.name, restoreDB.version);
        // only run changes when the db doesn't already exist
        openDBRequest.onupgradeneeded = event => {
          const request = event.target as IDBRequest<IDBDatabase>;
          const db = request.result;
          for (const objectStoreToRestore of restoreDB.objectStores) {
            const objectStore = db.createObjectStore(objectStoreToRestore.name, {
              autoIncrement: objectStoreToRestore.autoIncrement,
              keyPath: objectStoreToRestore.keyPath,
            });

            // A deleted high key still advances the generator. Seed before
            // adding the real rows, while this new store is guaranteed empty.
            const next = objectStoreToRestore.keyGeneratorValue;
            if (objectStore.autoIncrement && next !== undefined && next > 1) {
              const last = next - 1;
              if (typeof objectStore.keyPath === 'string') {
                const seed = objectStore.keyPath
                  .split('.')
                  .reduceRight<unknown>((value, part) => ({ [part]: value }), last);
                objectStore.add(seed);
              } else objectStore.add({}, last);
              objectStore.delete(last);
            }

            for (const restoreIndex of objectStoreToRestore.indexes) {
              // an index always has a key path
              if (restoreIndex.keyPath === null) continue;
              objectStore.createIndex(restoreIndex.name, restoreIndex.keyPath, {
                multiEntry: restoreIndex.multiEntry,
                unique: restoreIndex.unique,
              });
            }
          }
        };
        openDBRequest.onsuccess = async event => {
          const request = event.target as IDBRequest<IDBDatabase>;
          try {
            await restoreData(request.result, restoreDB);
            resolve();
          } catch (err) {
            reject(err);
          }
        };
        openDBRequest.onerror = () =>
          reject(openDBRequest.error ?? new Error('Failed to open IndexedDB'));
      });
    }),
  );
}

async function restoreData(db: IDBDatabase, restoreDB: IIndexedDB) {
  for (const objectStoreToRestore of restoreDB.objectStores) {
    const data = restoreDB.data?.[objectStoreToRestore.name];
    if (!data || !data.length) continue;
    const insertStore = db
      .transaction(objectStoreToRestore.name, 'readwrite')
      .objectStore(objectStoreToRestore.name);
    for (const record of data) {
      const { key, value } = TypeSerializer.parse(record);
      insertStore.add(value, key);
    }
    await new Promise((resolve, reject) => {
      insertStore.transaction.oncomplete = resolve;
      insertStore.transaction.onerror = event =>
        reject(
          (event.target as IDBRequest)?.error ??
            insertStore.transaction.error ??
            new Error('IndexedDB write failed'),
        );
    });
  }
}

// @ts-ignore
window.restoreUserStorage = restoreIndexedDb;
