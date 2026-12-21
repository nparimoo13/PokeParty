import { describe, expect, it } from "vitest";
import { getDataset } from "../src/engine/dataset";
import { buildDailyPack, guessDaily, publicDailyPack } from "../src/engine/daily";
import {
  applyDailyStreak,
  DAILY_PROMPT_COUNT,
  dailyHits,
  dailyShareText,
  emptyDailyProgress,
  emptyDailyStreak,
  previousDateKey,
  utcDateKey,
  visibleStreak,
} from "../src/shared/daily";

const ds = getDataset();

describe("utc dates", () => {
  it("keys a Date to a YYYY-MM-DD UTC day", () => {
    expect(utcDateKey(new Date("2026-12-21T23:30:00Z"))).toBe("2026-12-21");
    expect(utcDateKey(new Date("2026-12-22T00:00:00Z"))).toBe("2026-12-22");
    expect(previousDateKey("2026-12-21")).toBe("2026-12-20");
    expect(previousDateKey("2026-01-01")).toBe("2025-12-31");
  });
});

describe("streak", () => {
  it("starts at 1, stacks on consecutive days, and resets after a gap", () => {
    let s = applyDailyStreak(emptyDailyStreak(), "2026-12-20");
    expect(s).toEqual({ current: 1, best: 1, lastDate: "2026-12-20" });
    s = applyDailyStreak(s, "2026-12-21");
    expect(s).toEqual({ current: 2, best: 2, lastDate: "2026-12-21" });
    s = applyDailyStreak(s, "2026-12-21");
    expect(s.current).toBe(2);
    s = applyDailyStreak(s, "2026-12-23");
    expect(s).toEqual({ current: 1, best: 2, lastDate: "2026-12-23" });
  });

  it("keeps showing yesterday's streak until a UTC day is missed", () => {
    const s = applyDailyStreak(emptyDailyStreak(), "2026-12-20");
    expect(visibleStreak(s, "2026-12-20")).toBe(1);
    expect(visibleStreak(s, "2026-12-21")).toBe(1);
    expect(visibleStreak(s, "2026-12-22")).toBe(0);
  });
});

describe("daily pack", () => {
  it("builds the same 7 public prompts for a date, with no answer key", () => {
    const a = publicDailyPack("2026-12-21", ds);
    const b = publicDailyPack("2026-12-21", ds);
    expect(a.prompts).toHaveLength(DAILY_PROMPT_COUNT);
    expect(a).toEqual(b);
    expect(new Set(a.prompts.map((p) => p.text)).size).toBe(DAILY_PROMPT_COUNT);
    const json = JSON.stringify(a);
    expect(json).not.toMatch(/qualifiers|"answers":\[/);
  });

  it("changes the pack when the UTC day changes", () => {
    const a = publicDailyPack("2026-12-21", ds).prompts.map((p) => p.text);
    const b = publicDailyPack("2026-12-22", ds).prompts.map((p) => p.text);
    expect(a).not.toEqual(b);
  });

  it("prefers one category per prompt", () => {
    const pack = buildDailyPack(ds, "2026-12-21");
    expect(new Set(pack.map((p) => p.category)).size).toBeGreaterThanOrEqual(6);
  });

  it("accepts a real answer and rejects a miss, without exposing the key", () => {
    const pack = buildDailyPack(ds, "2026-12-21");
    const first = pack[0];
    const id = [...first.key.answers][0];
    const name = ds.get(id)!.name;
    const hit = guessDaily("2026-12-21", 0, name, ds);
    expect(hit.status).toBe("accepted");
    if (hit.status === "accepted") {
      expect(hit.hit.name).toBe(name);
      expect(hit.hit.points).toBeGreaterThanOrEqual(100);
    }
    const miss = guessDaily("2026-12-21", 0, "zzzz-not-a-pokemon", ds);
    expect(miss.status).toBe("unknown");
  });
});

describe("share line", () => {
  it("counts hits and paints a glyph row", () => {
    const p = emptyDailyProgress("2026-12-21");
    p.slots[0] = { name: "Eevee", sprite: null, domain: "pokemon", points: 120, tier: "common" };
    p.slots[1] = "skip";
    p.index = 2;
    expect(dailyHits(p)).toBe(1);
    expect(dailyShareText(p, 3)).toMatch(/1\/7/);
    expect(dailyShareText(p, 3)).toContain("🔥 3");
    expect(dailyShareText(p, 3)).toContain("⬜⬛");
  });
});
