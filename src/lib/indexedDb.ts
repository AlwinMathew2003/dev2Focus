const DATABASE_NAME = "promodoro-timer";
const DATABASE_VERSION = 1;
const STORE_NAME = "appData";

interface StoredRecord<T = unknown> {
  key: string;
  value: T;
  updatedAt: number;
}

let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is not available in this browser."));
  }

  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };

      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          databasePromise = null;
        };
        resolve(database);
      };
      request.onerror = () => {
        databasePromise = null;
        reject(request.error ?? new Error("Could not open the local database."));
      };
      request.onblocked = () => {
        databasePromise = null;
        reject(new Error("The local database upgrade is blocked by another tab."));
      };
    });
  }

  return databasePromise;
}

function runRequest<T>(
  mode: IDBTransactionMode,
  requestFactory: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDatabase().then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, mode);
        const request = requestFactory(transaction.objectStore(STORE_NAME));
        let result: T;
        let settled = false;

        request.onsuccess = () => {
          result = request.result;
        };
        request.onerror = () => {
          settled = true;
          reject(request.error ?? new Error("Database request failed."));
        };
        transaction.oncomplete = () => {
          if (!settled) resolve(result);
        };
        transaction.onabort = () => {
          if (settled) return;
          settled = true;
          reject(transaction.error ?? new Error("Database transaction aborted."));
        };
      }),
  );
}

/** Read one persisted value by key. */
export async function readRecord<T>(key: string): Promise<T | undefined> {
  const record = await runRequest<StoredRecord<T> | undefined>("readonly", (store) =>
    store.get(key),
  );
  return record?.value;
}

/** Read all records, optionally filtering to a key prefix. */
export async function readAllRecords<T>(prefix = ""): Promise<StoredRecord<T>[]> {
  const records = await runRequest<StoredRecord<T>[]>("readonly", (store) =>
    store.getAll(),
  );
  return records.filter((record) => record.key.startsWith(prefix));
}

/** Create a new record; rejects when the key already exists. */
export async function createRecord<T>(key: string, value: T): Promise<void> {
  await runRequest<IDBValidKey>("readwrite", (store) =>
    store.add({ key, value, updatedAt: Date.now() } satisfies StoredRecord<T>),
  );
}

/** Create or replace a record by key. */
export async function updateRecord<T>(key: string, value: T): Promise<void> {
  await runRequest<IDBValidKey>("readwrite", (store) =>
    store.put({ key, value, updatedAt: Date.now() } satisfies StoredRecord<T>),
  );
}

/** Delete one record by key. */
export async function deleteRecord(key: string): Promise<void> {
  await runRequest<undefined>("readwrite", (store) => store.delete(key));
}
