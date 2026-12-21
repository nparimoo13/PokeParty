import type { AnswerDomain, PublicPrompt, RarityTier } from "./protocol";

/** One answer per prompt, seven prompts, once a UTC day. */
export const DAILY_PROMPT_COUNT = 7;
/** Seconds on each prompt, same as Krillion's Daily Dive. */
export const DAILY_TURN_SECONDS = 25;
export const DAILY_TURN_MS = DAILY_TURN_SECONDS * 1000;

export type DailyHit = {
  name: string;
  sprite: string | null;
  domain: AnswerDomain;
  points: number;
  tier: RarityTier;
};

export type DailySlot = DailyHit | "skip" | "timeout";

export type DailyProgress = {
  date: string;
  /** 0..7; 7 means the pack is done. */
  index: number;
  slots: (DailySlot | null)[];
  /** Epoch ms when the current prompt's 25s fuse started. Null until they see it. */
  fuseStartedAt: number | null;
};

export type DailyStreak = {
  current: number;
  best: number;
  lastDate: string | null;
};

export type DailyPackPayload = {
  date: string;
  prompts: PublicPrompt[];
};

/** UTC calendar day, e.g. `2026-12-21`. The pack and the streak both key off this. */
export function utcDateKey(at: Date = new Date()): string {
  return at.toISOString().slice(0, 10);
}

export function previousDateKey(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d - 1));
  return next.toISOString().slice(0, 10);
}

export function dateSeed(date: string): number {
  let h = 2166136261;
  const s = `pokeparty-daily:${date}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function emptyDailyProgress(date: string): DailyProgress {
  return { date, index: 0, slots: Array.from({ length: DAILY_PROMPT_COUNT }, () => null), fuseStartedAt: null };
}

export function dailyFuseRemainingMs(startedAt: number | null | undefined, now = Date.now()): number | null {
  if (startedAt == null) return null;
  return Math.max(0, startedAt + DAILY_TURN_MS - now);
}

/** Light the fuse the first time this prompt is shown. Later calls keep the original start. */
export function withDailyFuse(progress: DailyProgress, now: number): DailyProgress {
  if (progress.index >= DAILY_PROMPT_COUNT || progress.fuseStartedAt != null) return progress;
  return { ...progress, fuseStartedAt: now };
}

/** Record a hit, skip, or timeout on the current prompt. Stale indexes (late guesses after a timeout) are ignored. */
export function applyDailySlot(progress: DailyProgress, slot: DailySlot, atIndex: number): DailyProgress | null {
  if (atIndex !== progress.index || atIndex >= DAILY_PROMPT_COUNT) return null;
  const slots = [...progress.slots];
  slots[atIndex] = slot;
  return { date: progress.date, index: atIndex + 1, slots, fuseStartedAt: null };
}

export function emptyDailyStreak(): DailyStreak {
  return { current: 0, best: 0, lastDate: null };
}

/** Streak still counts if they played yesterday and have not missed a UTC day yet. */
export function visibleStreak(streak: DailyStreak, today: string): number {
  if (streak.lastDate === today || streak.lastDate === previousDateKey(today)) return streak.current;
  return 0;
}

/** Call once when they finish today's pack. Same-day repeats are no-ops. */
export function applyDailyStreak(streak: DailyStreak, date: string): DailyStreak {
  if (streak.lastDate === date) return streak;
  const current = streak.lastDate === previousDateKey(date) ? streak.current + 1 : 1;
  return { current, best: Math.max(streak.best, current), lastDate: date };
}

export function isDailyHit(slot: DailySlot | null): slot is DailyHit {
  return Boolean(slot) && slot !== "skip" && slot !== "timeout";
}

export function dailyHits(progress: DailyProgress): number {
  return progress.slots.filter(isDailyHit).length;
}

export function dailyPoints(progress: DailyProgress): number {
  return progress.slots.reduce((n, s) => n + (isDailyHit(s) ? s.points : 0), 0);
}

const TIER_GLYPH: Record<RarityTier, string> = {
  common: "⬜",
  uncommon: "🟩",
  rare: "🟦",
  ultra: "🟨",
};

export function dailyShareText(progress: DailyProgress, streak: number): string {
  const row = progress.slots
    .map((s) => (s === "skip" || s === "timeout" || s == null ? "⬛" : TIER_GLYPH[s.tier]))
    .join("");
  const fire = streak > 0 ? ` · 🔥 ${streak}` : "";
  return `PokéParty Daily ${progress.date}\n${dailyHits(progress)}/${DAILY_PROMPT_COUNT} · ${dailyPoints(progress)} pts${fire}\n${row}`;
}

export function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
