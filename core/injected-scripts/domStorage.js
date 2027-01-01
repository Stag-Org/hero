"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
function dumpStorage(storage) {
    const store = [];
    for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        const value = key === null ? null : storage.getItem(key);
        // skip an entry removed while reading
        if (key !== null && value !== null)
            store.push([key, value]);
    }
    return store;
}
async function exportIndexedDbs(dbNames) {
    if (!dbNames || !dbNames.length)
        return [];
    return await Promise.all(dbNames.map(async (name) => {
        const openDBRequest = window.indexedDB.open(name);
        const idbDatabase = await new Promise((resolve, reject) => {
            let missing = false;
            openDBRequest.onupgradeneeded = event => {
                // No version was requested, so an upgrade means the name is stale.
                if (event.oldVersion === 0) {
                    missing = true;
                    openDBRequest.transaction?.abort();
                }
            };
            openDBRequest.onerror = event => {
                if (!missing)
                    return reject(openDBRequest.error);
                event.preventDefault();
                resolve(undefined);
            };
            openDBRequest.onsuccess = event => {
                resolve(event.target.result);
            };
        });
        if (!idbDatabase)
            return;
        try {
            const objectStoreNames = Array.from(idbDatabase.objectStoreNames);
            if (!objectStoreNames.length)
                return;
            const transaction = idbDatabase.transaction(objectStoreNames, 'readonly');
            const data = {};
            const db = {
                name,
                version: idbDatabase.version,
                objectStores: [],
                data,
            };
            for (const objectStoreName of objectStoreNames) {
                const store = transaction.objectStore(objectStoreName);
                db.objectStores.push({
                    name: objectStoreName,
                    indexes: Array.from(store.indexNames).map(idxName => {
                        const index = store.index(idxName);
                        return {
                            name: index.name,
                            keyPath: index.keyPath,
                            unique: index.unique,
                            multiEntry: index.multiEntry,
                        };
                    }),
                    keyPath: store.keyPath,
                    autoIncrement: store.autoIncrement,
                });
                data[objectStoreName] = await readStoreData(store);
            }
            return db;
        }
        finally {
            idbDatabase.close();
        }
    }));
}
async function readStoreData(store) {
    const data = [];
    await new Promise((resolve, reject) => {
        const cursorQuery = store.openCursor();
        cursorQuery.onsuccess = event => {
            const cursor = event.target.result;
            if (cursor) {
                const key = store.keyPath === null ? cursor.key : undefined;
                try {
                    data.push(TypeSerializer.stringify({ key, value: cursor.value }));
                    cursor.continue();
                }
                catch (error) {
                    reject(error);
                }
            }
            else {
                resolve();
            }
        };
        cursorQuery.onerror = () => reject(cursorQuery.error);
    });
    return data;
}
// @ts-ignore
window.exportDomStorage = async (dbNames) => {
    return {
        localStorage: dumpStorage(localStorage),
        sessionStorage: dumpStorage(sessionStorage),
        indexedDB: await exportIndexedDbs(dbNames),
    };
};
//# sourceMappingURL=domStorage.js.map