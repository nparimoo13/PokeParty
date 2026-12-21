import { describe, expect, it } from "vitest";
import { LOFI_TRACKS, nextLofiIndex } from "../src/lib/lofi";
import { NIGHT_LOFI } from "../src/lib/nightLofi";
import { clampVolume, musicBedFor, tenseLoopSeconds } from "../src/lib/sound";

describe("musicBedFor", () => {
  it("keeps the lofi playlist on every quiet screen", () => {
    expect(musicBedFor({ phase: "lobby", reducedMotion: false })).toBe("city");
    expect(musicBedFor({ phase: "intro", reducedMotion: false })).toBe("city");
    expect(musicBedFor({ phase: "roundOver", reducedMotion: false })).toBe("city");
    expect(musicBedFor({ phase: "gameOver", reducedMotion: false })).toBe("city");
    expect(musicBedFor({ phase: "turn", secondsLeft: 8, reducedMotion: false })).toBe("city");
  });

  it("plays the tense bed in the last 3s of a turn", () => {
    expect(musicBedFor({ phase: "turn", secondsLeft: 3, reducedMotion: false })).toBe("tense");
    expect(musicBedFor({ phase: "turn", secondsLeft: 1, reducedMotion: false })).toBe("tense");
    expect(musicBedFor({ phase: "turn", secondsLeft: 4, reducedMotion: false })).toBe("city");
    expect(musicBedFor({ phase: "turn", secondsLeft: 0, reducedMotion: false })).toBe("city");
  });

  it("stays quiet under prefers-reduced-motion", () => {
    expect(musicBedFor({ phase: "lobby", reducedMotion: true })).toBeNull();
    expect(musicBedFor({ phase: "turn", secondsLeft: 2, reducedMotion: true })).toBeNull();
  });
});

describe("night lofi mix", () => {
  it("points at the HITO YouTube playlist", () => {
    expect(NIGHT_LOFI.id).toBe("cIZhlFIyJ_Y");
    expect(NIGHT_LOFI.page).toBe("https://www.youtube.com/watch?v=cIZhlFIyJ_Y");
  });
});

describe("lofi playlist", () => {
  it("keeps several rainy-town tracks as a fallback", () => {
    expect(LOFI_TRACKS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(LOFI_TRACKS.map((t) => t.src)).size).toBe(LOFI_TRACKS.length);
    expect(LOFI_TRACKS[0]?.title).toBe("Rainy City");
    expect(nextLofiIndex(0)).toBe(1);
    expect(nextLofiIndex(LOFI_TRACKS.length - 1)).toBe(0);
  });
});

describe("loop lengths", () => {
  it("the tense loop is a short heartbeat you can tile for 3s", () => {
    expect(tenseLoopSeconds()).toBeCloseTo((60 / 150) * 2, 5);
    expect(tenseLoopSeconds()).toBeGreaterThan(0.5);
    expect(tenseLoopSeconds()).toBeLessThan(1.5);
  });
});

describe("clampVolume", () => {
  it("keeps the slider in 0–1", () => {
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(0.41)).toBe(0.41);
    expect(clampVolume(Number.NaN)).toBe(0.7);
  });
});
