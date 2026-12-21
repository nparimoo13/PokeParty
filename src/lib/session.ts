"use client";

import { useSyncExternalStore } from "react";

const NICK = "pokeparty:nickname";
const MASCOT = "pokeparty:mascot";
const token = (code: string) => `pokeparty:token:${code}`;

type Store = "local" | "session";

function storage(store: Store): Storage | null {
  try {
    return store === "local" ? localStorage : sessionStorage;
  } catch {
    return null;
  }
}

function read(store: Store, key: string) {
  try {
    return storage(store)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(store: Store, key: string, value: string | null) {
  try {
    if (value === null) storage(store)?.removeItem(key);
    else storage(store)?.setItem(key, value);
  } catch {
    // Private mode etc.: rejoining after a refresh just falls back to nickname matching.
  }
}

const nickListeners = new Set<() => void>();

/** Saved nickname; null while server-rendering/hydrating so markup matches. */
export function useStoredNickname(): string | null {
  return useSyncExternalStore(
    (cb) => {
      nickListeners.add(cb);
      return () => nickListeners.delete(cb);
    },
    () => read("local", NICK) ?? "",
    () => null,
  );
}

/**
 * The nickname is remembered across visits; the seat token is per tab (sessionStorage),
 * so it survives a refresh but two tabs never fight over the same seat.
 */
export const session = {
  nickname: () => read("local", NICK) ?? "",
  setNickname: (n: string) => {
    write("local", NICK, n);
    nickListeners.forEach((l) => l());
  },
  mascot: () => read("local", MASCOT) ?? undefined,
  setMascot: (id: string) => write("local", MASCOT, id),
  token: (code: string) => read("session", token(code)) ?? undefined,
  setToken: (code: string, t: string | null) => write("session", token(code), t),
};
