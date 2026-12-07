"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { readRecord as readIndexedRecord, updateRecord } from "@/lib/indexedDb";
import {
  readRecord as readStoredRecord,
  writeRecord as writeStoredRecord,
} from "@/lib/desktop-storage";
import { sanitizeStoredValue } from "@/lib/storageValidation";

type Listener = () => void;

type DesktopWindow = Window & {
  desktopApp?: { isElectron?: boolean };
};

const listenersByKey = new Map<string, Set<Listener>>();
const cache = new Map<string, unknown>();
const revisions = new Map<string, number>();
let broadcastChannel: BroadcastChannel | null = null;

// Electron loads the exported app from file://. IndexedDB is unreliable there
// and opening it adds async work to every mount, so localStorage is the source
// of truth for the synchronous first render in the desktop app, while the
// dedicated data folder on disk (see electron/main.js store:* handlers) keeps
// the durable copy. The web build keeps using IndexedDB.
function isDesktopApp() {
  if (typeof window === "undefined") return false;

  return (window as DesktopWindow).desktopApp?.isElectron === true;
}

function readLegacyValue<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;

  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function writeLegacyValue<T>(key: string, value: T) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Both storage mechanisms can be unavailable in private/restricted contexts.
  }
}

function readSnapshot<T>(key: string, fallback: T): T {
  if (!cache.has(key)) {
    const seed = sanitizeStoredValue(
      key,
      readLegacyValue<unknown>(key, fallback),
      fallback,
    );
    cache.set(key, seed);
  }

  return cache.get(key) as T;
}

function notify(key: string) {
  listenersByKey.get(key)?.forEach((listener) => listener());
}

function subscribe(key: string, listener: Listener) {
  let listeners = listenersByKey.get(key);
  if (!listeners) {
    listeners = new Set();
    listenersByKey.set(key, listeners);
  }
  listeners.add(listener);

  if (!isDesktopApp() && typeof BroadcastChannel !== "undefined") {
    broadcastChannel ??= new BroadcastChannel("promodoro-db-updates");
    broadcastChannel.onmessage = (event: MessageEvent<{ key?: string }>) => {
      const changedKey = event.data?.key;
      if (!changedKey) return;
      void readIndexedRecord(changedKey).then((value) => {
        if (value === undefined) return;
        cache.set(
          changedKey,
          sanitizeStoredValue(changedKey, value, cache.get(changedKey)),
        );
        notify(changedKey);
      }).catch(() => undefined);
    };
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) listenersByKey.delete(key);
  };
}

export function usePersistentState<T>(key: string, initialValue: T) {
  const subscribeToStore = useCallback(
    (listener: Listener) => subscribe(key, listener),
    [key],
  );

  const getSnapshot = useCallback(
    () => readSnapshot(key, initialValue),
    [key, initialValue],
  );

  const getServerSnapshot = useCallback(() => initialValue, [initialValue]);

  const value = useSyncExternalStore(
    subscribeToStore,
    getSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    if (isDesktopApp()) {
      // The folder is the desktop source of truth. If no file exists yet,
      // migrate the prior localStorage value (or the default) into it.
      const revisionAtStart = revisions.get(key) ?? 0;
      void readStoredRecord<T>(key).then(async (storedValue) => {
        if ((revisions.get(key) ?? 0) !== revisionAtStart) return;
        if (storedValue !== undefined) {
          const sanitized = sanitizeStoredValue(key, storedValue, initialValue);
          cache.set(key, sanitized);
          writeLegacyValue(key, sanitized);
        } else {
          const legacyValue = sanitizeStoredValue(
            key,
            readLegacyValue<unknown>(key, initialValue),
            initialValue,
          );
          cache.set(key, legacyValue);
          await writeStoredRecord(key, legacyValue);
          if ((revisions.get(key) ?? 0) !== revisionAtStart) return;
        }
        notify(key);
      }).catch(() => undefined);
      return;
    }

    const revisionAtStart = revisions.get(key) ?? 0;

    void readIndexedRecord<T>(key).then(async (storedValue) => {
      if ((revisions.get(key) ?? 0) !== revisionAtStart) return;

      if (storedValue === undefined) {
        // Migrate existing data once, then use IndexedDB as the source of truth.
        const legacyValue = sanitizeStoredValue(
          key,
          readLegacyValue<unknown>(key, initialValue),
          initialValue,
        );
        await updateRecord(key, legacyValue);
        if ((revisions.get(key) ?? 0) !== revisionAtStart) return;
        cache.set(key, legacyValue);
      } else {
        cache.set(
          key,
          sanitizeStoredValue(key, storedValue, initialValue),
        );
      }
      notify(key);
    }).catch(() => {
      // Keep the in-memory/legacy value available if IndexedDB is unavailable.
    });
  }, [key, initialValue]);

  const setValue = useCallback(
    (next: T | ((current: T) => T)) => {
      const current = readSnapshot(key, initialValue);
      const resolved =
        typeof next === "function"
          ? (next as (current: T) => T)(current)
          : next;
      const sanitized = sanitizeStoredValue(key, resolved, initialValue);

      revisions.set(key, (revisions.get(key) ?? 0) + 1);
      cache.set(key, sanitized);
      notify(key);

      if (isDesktopApp()) {
        writeLegacyValue(key, sanitized);
        void writeStoredRecord(key, sanitized).catch((error: unknown) => {
          console.error("Could not save Pomodoro data to the desktop folder.", error);
        });
        return;
      }

      void updateRecord(key, sanitized)
        .then(() => broadcastChannel?.postMessage({ key }))
        .catch(() => writeLegacyValue(key, sanitized));
    },
    [key, initialValue],
  );

  return [value, setValue] as const;
}
