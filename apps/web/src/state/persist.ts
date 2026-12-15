import { useSyncExternalStore } from "react";

/**
 * Tiny persisted store on localStorage. M4 replaces this with the
 * authoritative server, but the hook API stays the same.
 */
export function createPersistedStore<T>(key: string, initial: T) {
  let value: T = load();
  const listeners = new Set<() => void>();

  function load(): T {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  }

  function set(next: T | ((prev: T) => T)) {
    value = typeof next === "function" ? (next as (p: T) => T)(value) : next;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full or unavailable: keep in memory */
    }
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
