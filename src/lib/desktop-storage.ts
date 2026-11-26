type DesktopWindow = Window & {
  desktopStorage?: {
    get: (key: string) => Promise<unknown>;
    set: (key: string, value: unknown) => Promise<void>;
    delete: (key: string) => Promise<void>;
    folderPath: () => Promise<string>;
    openFolder: () => Promise<string>;
  };
};

function getDesktopStorage() {
  if (typeof window === "undefined") return undefined;
  return (window as DesktopWindow).desktopStorage;
}

/** Read a stored record by key from the dedicated data folder. */
export async function readRecord<T>(key: string): Promise<T | undefined> {
  const storage = getDesktopStorage();
  if (!storage) return undefined;

  const value = await storage.get(key);
  return value === null ? undefined : (value as T);
}

/** Create or replace a record by key in the dedicated data folder. */
export async function writeRecord<T>(key: string, value: T): Promise<void> {
  const storage = getDesktopStorage();
  if (!storage) return;

  await storage.set(key, value);
}

/** Delete a record by key from the dedicated data folder. */
export async function deleteRecord(key: string): Promise<void> {
  const storage = getDesktopStorage();
  if (!storage) return;

  await storage.delete(key);
}

export function isDesktopStorageAvailable(): boolean {
  return Boolean(getDesktopStorage());
}

/** Return the full path of the dedicated desktop data folder. */
export async function getDesktopDataFolderPath(): Promise<string | undefined> {
  return getDesktopStorage()?.folderPath();
}

/** Open the dedicated desktop data folder in the operating system file manager. */
export async function openDesktopDataFolder(): Promise<void> {
  const storage = getDesktopStorage();
  if (!storage) return;

  const error = await storage.openFolder();
  if (error) throw new Error(error);
}
