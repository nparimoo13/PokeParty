"use client";

import { useSyncExternalStore } from "react";
import {
  applyDailyStreak,
  DAILY_PROMPT_COUNT,
  emptyDailyProgress,
  emptyDailyStreak,
  type DailyProgress,
  type DailySlot,
  type DailyStreak,
} from "@/shared/daily";

const KEY = "pokeparty:daily";
const listeners = new Set<() => void>();

export type DailySave = { progress: DailyProgress; streak: DailyStreak };

const FALLBACK: DailySave = { progress: emptyDailyProgress(""), streak: emptyDailyStreak() };

let cache: { raw: string; value: DailySave } | null = null;

function notify() {
  listeners.forEach((l) => l());
}

function parse(raw: string | null): DailySave {
  if (!raw) return { progress: emptyDailyProgress(""), streak: emptyDailyStreak() };
  try {
    const v = JSON.parse(raw) as Partial<DailySave>;
    const streak: DailyStreak = {
      current: Number(v.streak?.current) || 0,
      best: Number(v.streak?.best) || 0,
      lastDate: typeof v.streak?.lastDate === "string" ? v.streak.lastDate : null,
    };
    const date = typeof v.progress?.date === "string" ? v.progress.date : "";
    const slots = Array.from({ length: DAILY_PROMPT_COUNT }, (_, i) => v.progress?.slots?.[i] ?? null);
    const index = Math.min(DAILY_PROMPT_COUNT, Math.max(0, Number(v.progress?.index) || 0));
    return { progress: { date, index, slots }, streak };
  } catch {
    return { progress: emptyDailyProgress(""), streak: emptyDailyStreak() };
  }
}

function read(): DailySave {
  try {
    const raw = localStorage.getItem(KEY) ?? "";
    if (cache && cache.raw === raw) return cache.value;
    const value = parse(raw || null);
    cache = { raw, value };
    return value;
  } catch {
    return FALLBACK;
  }
}

function write(next: DailySave) {
  try {
    const raw = JSON.stringify(next);
    localStorage.setItem(KEY, raw);
    cache = { raw, value: next };
  } catch {
    cache = { raw: "", value: next };
  }
  notify();
}

/** Progress for this UTC day; leftover in-progress from yesterday does not carry over. */
export function progressForDate(save: DailySave, date: string): DailyProgress {
  return save.progress.date === date ? save.progress : emptyDailyProgress(date);
}

export function recordDailySlot(date: string, slot: DailySlot): DailySave {
  const save = read();
  const current = progressForDate(save, date);
  if (current.index >= DAILY_PROMPT_COUNT) return { progress: current, streak: save.streak };
  const slots = [...current.slots];
  slots[current.index] = slot;
  const index = current.index + 1;
  const progress: DailyProgress = { date, index, slots };
  const streak = index >= DAILY_PROMPT_COUNT ? applyDailyStreak(save.streak, date) : save.streak;
  const next = { progress, streak };
  write(next);
  return next;
}

/** Subscribe to daily save. Null while hydrating so markup matches the server. */
export function useDailySave(): DailySave | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => null,
  );
}
