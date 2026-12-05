/**
 * A tiny promise wrapper over one IndexedDB object store, used by the on-device vaults. IndexedDB
 * is the browser's built-in database; its own interface reports results through callbacks, which
 * this file turns into promises.
 */
interface KeyValueStore {
  read<T>(key: string): Promise<T | undefined>;
  write(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

/**
 * The key-value store in the IndexedDB database with this name. Every database holds one object
 * store, "values". The database is opened on first use and the connection is reused after that.
 */
export function keyValueStore(name: string): KeyValueStore {
  let opening: Promise<IDBDatabase> | null = null;
  const open = () => {
    opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      // Runs only when the database is first created on this device (version 1).
      request.onupgradeneeded = () => request.result.createObjectStore("values");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return opening;
  };
  /** Makes one change in a read-write transaction; resolves once the change is saved on disk. */
  const commit = async (change: (store: IDBObjectStore) => void) => {
    const database = await open();
    return new Promise<void>((resolve, reject) => {
      const transaction = database.transaction("values", "readwrite");
      change(transaction.objectStore("values"));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  };
  return {
    async read<T>(key: string) {
      const database = await open();
      return new Promise<T | undefined>((resolve, reject) => {
        const request = database.transaction("values").objectStore("values").get(key);
        request.onsuccess = () => resolve(request.result as T | undefined);
        request.onerror = () => reject(request.error);
      });
    },
    write: (key, value) => commit((store) => store.put(value, key)),
    remove: (key) => commit((store) => store.delete(key)),
  };
}
