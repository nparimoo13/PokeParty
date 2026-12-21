import { describe, expect, it } from "vitest";
import { clampVolume, lobbyLoopSeconds, musicBedFor, tenseLoopSeconds } from "../src/lib/sound";

describe("musicBedFor", () => {
  it("plays the 8-bar loop in the lobby", () => {
    expect(musicBedFor({ phase: "lobby", reducedMotion: false })).toBe("lobby");
  });

  it("plays the tense bed in the last 3s of a turn", () => {
    expect(musicBedFor({ phase: "turn", secondsLeft: 3, reducedMotion: false })).toBe("tense");
    expect(musicBedFor({ phase: "turn", secondsLeft: 1, reducedMotion: false })).toBe("tense");
    expect(musicBedFor({ phase: "turn", secondsLeft: 4, reducedMotion: false })).toBeNull();
    expect(musicBedFor({ phase: "turn", secondsLeft: 0, reducedMotion: false })).toBeNull();
  });

  it("stays quiet under prefers-reduced-motion", () => {
    expect(musicBedFor({ phase: "lobby", reducedMotion: true })).toBeNull();
    expect(musicBedFor({ phase: "turn", secondsLeft: 2, reducedMotion: true })).toBeNull();
  });

  it("does not bed the intro, results, or a mid-turn clock", () => {
    expect(musicBedFor({ phase: "intro", secondsLeft: 2, reducedMotion: false })).toBeNull();
    expect(musicBedFor({ phase: "roundOver", secondsLeft: 2, reducedMotion: false })).toBeNull();
    expect(musicBedFor({ phase: "gameOver", reducedMotion: false })).toBeNull();
  });
});

describe("loop lengths", () => {
  it("the lobby loop is 8 bars", () => {
    expect(lobbyLoopSeconds()).toBeCloseTo((60 / 108) * 4 * 8, 5);
    expect(lobbyLoopSeconds()).toBeGreaterThan(16);
    expect(lobbyLoopSeconds()).toBeLessThan(20);
  });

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
