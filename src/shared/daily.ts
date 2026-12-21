import type { AnswerDomain, PublicPrompt, RarityTier } from "./protocol";

/** One answer per prompt, seven prompts, once a UTC day. */
export const DAILY_PROMPT_COUNT = 7;

export type DailyHit = {
  name: string;
  sprite: string | null;
  domain: AnswerDomain;
  points: number;
  tier: RarityTier;
};

export type DailySlot = DailyHit | "skip";

export type DailyProgress = {
  date: string;
  /** 0..7; 7 means the pack is done. */
  index: number;
  slots: (DailySlot | null)[];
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
  return { date, index: 0, slots: Array.from({ length: DAILY_PROMPT_COUNT }, () => null) };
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

export function dailyHits(progress: DailyProgress): number {
  return progress.slots.filter((s): s is DailyHit => Boolean(s) && s !== "skip").length;
}

export function dailyPoints(progress: DailyProgress): number {
  return progress.slots.reduce((n, s) => n + (s && s !== "skip" ? s.points : 0), 0);
}

const TIER_GLYPH: Record<RarityTier, string> = {
  common: "⬜",
  uncommon: "🟩",
  rare: "🟦",
  ultra: "🟨",
};

export function dailyShareText(progress: DailyProgress, streak: number): string {
  const row = progress.slots
    .map((s) => (s === "skip" || s == null ? "⬛" : TIER_GLYPH[s.tier]))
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
