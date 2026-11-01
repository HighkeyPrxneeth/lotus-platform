/** A tiny promise wrapper over one IndexedDB object store, used by the on-device vaults. */
export interface KeyValueStore {
  read<T>(key: string): Promise<T | undefined>;
  write(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

export function keyValueStore(name: string): KeyValueStore {
  let database: Promise<IDBDatabase> | null = null;
  const open = () => {
    database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("values");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return database;
  };
  const commit = async (change: (store: IDBObjectStore) => void) => {
    const db = await open();
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction("values", "readwrite");
      change(tx.objectStore("values"));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };
  return {
    async read<T>(key: string) {
      const db = await open();
      return new Promise<T | undefined>((resolve, reject) => {
        const request = db.transaction("values").objectStore("values").get(key);
        request.onsuccess = () => resolve(request.result as T | undefined);
        request.onerror = () => reject(request.error);
      });
    },
    write: (key, value) => commit((store) => store.put(value, key)),
    remove: (key) => commit((store) => store.delete(key)),
  };
}
