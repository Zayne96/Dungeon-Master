import { useSyncExternalStore } from "react";
import { idbGet, idbSet } from "./idb";

/**
 * Small persisted stores. Values live in IndexedDB (room for books and logs);
 * `hydrateStores` reads them before the app renders, so reads stay synchronous.
 * Older saves in localStorage move across on first start.
 */
const registry: { key: string; hydrate: () => Promise<void> }[] = [];
let hydrated = false;

export async function hydrateStores() {
  hydrated = true;
  await Promise.all(registry.map((r) => r.hydrate()));
}

export function createPersistedStore<T>(key: string, initial: T) {
  let value: T = readLocal() ?? initial;
  const listeners = new Set<() => void>();

  function merge(parsed: T): T {
    // New settings keys get their defaults when an older save is loaded.
    return isPlainObject(initial) && isPlainObject(parsed)
      ? ({ ...initial, ...parsed } as T)
      : parsed;
  }

  function readLocal(): T | undefined {
    try {
      const raw = localStorage.getItem(key);
      return raw ? merge(JSON.parse(raw) as T) : undefined;
    } catch {
      return undefined;
    }
  }

  async function hydrate() {
    const stored = await idbGet<T>(key);
    if (stored !== undefined) value = merge(stored);
    else {
      // First start with IndexedDB: carry over what localStorage held.
      const old = readLocal();
      if (old !== undefined && (await idbSet(key, old))) localStorage.removeItem(key);
    }
    listeners.forEach((l) => l());
  }
  if (hydrated)
    throw new Error(`${key} was created after the saves were read. Define it in stores.ts.`);
  registry.push({ key, hydrate });

  let saving = Promise.resolve();
  function save() {
    const snapshot = value;
    saving = saving.then(async () => {
      if (await idbSet(key, snapshot)) return;
      try {
        localStorage.setItem(key, JSON.stringify(snapshot));
      } catch {
        console.warn(`Could not save ${key}: this browser's storage is full.`);
      }
    });
  }

  function set(next: T | ((prev: T) => T)) {
    value = typeof next === "function" ? (next as (p: T) => T)(value) : next;
    save();
    listeners.forEach((l) => l());
  }

  function subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  }

  function use(): T {
    return useSyncExternalStore(
      subscribe,
      () => value,
      () => value,
    );
  }

  return { get: () => value, set, subscribe, use };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
