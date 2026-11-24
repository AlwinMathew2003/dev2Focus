"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { readRecord, updateRecord } from "@/lib/indexedDb";

type Listener = () => void;

const listenersByKey = new Map<string, Set<Listener>>();
const cache = new Map<string, unknown>();
const revisions = new Map<string, number>();
let broadcastChannel: BroadcastChannel | null = null;

function readLegacyValue<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function writeLegacyValue<T>(key: string, value: T) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Both storage mechanisms can be unavailable in private/restricted contexts.
  }
}

function readSnapshot<T>(key: string, fallback: T): T {
  if (!cache.has(key)) {
    cache.set(key, readLegacyValue(key, fallback));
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

  if (typeof BroadcastChannel !== "undefined") {
    broadcastChannel ??= new BroadcastChannel("promodoro-db-updates");
    broadcastChannel.onmessage = (event: MessageEvent<{ key?: string }>) => {
      const changedKey = event.data?.key;
      if (!changedKey) return;
      void readRecord(changedKey).then((value) => {
        if (value === undefined) return;
        cache.set(changedKey, value);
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
    const revisionAtStart = revisions.get(key) ?? 0;

    void readRecord<T>(key).then(async (storedValue) => {
      if ((revisions.get(key) ?? 0) !== revisionAtStart) return;

      if (storedValue === undefined) {
        // Migrate existing data once, then use IndexedDB as the source of truth.
        const legacyValue = readLegacyValue(key, initialValue);
        await updateRecord(key, legacyValue);
        if ((revisions.get(key) ?? 0) !== revisionAtStart) return;
        cache.set(key, legacyValue);
      } else {
        cache.set(key, storedValue);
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

      revisions.set(key, (revisions.get(key) ?? 0) + 1);
      cache.set(key, resolved);
      notify(key);
      void updateRecord(key, resolved)
        .then(() => broadcastChannel?.postMessage({ key }))
        .catch(() => writeLegacyValue(key, resolved));
    },
    [key, initialValue],
  );

  return [value, setValue] as const;
}
