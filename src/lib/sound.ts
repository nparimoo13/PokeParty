"use client";

import { useSyncExternalStore } from "react";

/** Tiny synthesized sound effects (no audio files), with a persisted mute toggle. */

const KEY = "pokeparty:muted";
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;

function isMuted() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean) {
  try {
    localStorage.setItem(KEY, muted ? "1" : "0");
  } catch {}
  listeners.forEach((l) => l());
}

export function useMuted() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    isMuted,
    () => true,
  );
}

type Note = { f: number; at: number; dur: number; type?: OscillatorType; gain?: number };

function play(notes: Note[]) {
  if (typeof window === "undefined" || isMuted()) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = n.type ?? "triangle";
      osc.frequency.value = n.f;
      const start = now + n.at;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(n.gain ?? 0.18, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + n.dur + 0.02);
    }
  } catch {
    // Audio is optional.
  }
}

export const sfx = {
  correct: () => play([{ f: 660, at: 0, dur: 0.12 }, { f: 990, at: 0.09, dur: 0.22 }]),
  rare: () =>
    play([
      { f: 660, at: 0, dur: 0.1 },
      { f: 880, at: 0.08, dur: 0.1 },
      { f: 1320, at: 0.16, dur: 0.3 },
    ]),
  wrong: () => play([{ f: 180, at: 0, dur: 0.18, type: "square", gain: 0.08 }]),
  duplicate: () => play([{ f: 330, at: 0, dur: 0.08, type: "square", gain: 0.07 }, { f: 300, at: 0.1, dur: 0.1, type: "square", gain: 0.07 }]),
  tick: () => play([{ f: 1200, at: 0, dur: 0.04, type: "sine", gain: 0.06 }]),
  yourTurn: () => play([{ f: 520, at: 0, dur: 0.08, type: "sine" }, { f: 780, at: 0.08, dur: 0.14, type: "sine" }]),
  lifeLost: () =>
    play([
      { f: 440, at: 0, dur: 0.15, type: "sawtooth", gain: 0.08 },
      { f: 330, at: 0.14, dur: 0.15, type: "sawtooth", gain: 0.08 },
      { f: 220, at: 0.28, dur: 0.3, type: "sawtooth", gain: 0.08 },
    ]),
  win: () =>
    play([523, 659, 784, 1047].map((f, i) => ({ f, at: i * 0.12, dur: i === 3 ? 0.5 : 0.14 }))),
};
