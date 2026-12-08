/**
 * Safe browser storage helpers that handle SSR and restricted-storage environments
 * cleanly without empty catch blocks.
 */

export function readStorageString(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch (err) {
    console.warn(`[focient-storage] Failed to read key "${key}":`, err);
    return null;
  }
}

export function writeStorageString(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch (err) {
    console.warn(`[focient-storage] Failed to write key "${key}":`, err);
  }
}

export function removeStorageKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
  } catch (err) {
    console.warn(`[focient-storage] Failed to remove key "${key}":`, err);
  }
}

export function readStorageJson<T>(key: string): T | null {
  const raw = readStorageString(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[focient-storage] Failed to parse JSON for key "${key}":`, err);
    return null;
  }
}

export function writeStorageJson(key: string, value: unknown): void {
  try {
    writeStorageString(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[focient-storage] Failed to serialize JSON for key "${key}":`, err);
  }
}
