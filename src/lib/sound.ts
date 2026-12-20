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

type Note = {
  /** Frequency in Hz. */
  f: number;
  /** Start offset in seconds. */
  at: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  /** Optional glide target frequency. */
  to?: number;
  /** Attack time in seconds: a slower attack is what keeps a tone from sounding clicky. */
  attack?: number;
};

// Everything goes through one gentle low-pass + master volume, which rounds off any harshness.
let chain: BiquadFilterNode | null = null;
function output(c: AudioContext) {
  if (!chain) {
    chain = c.createBiquadFilter();
    chain.type = "lowpass";
    chain.frequency.value = 1800;
    chain.Q.value = 0.4;
    const volume = c.createGain();
    volume.gain.value = 0.7;
    chain.connect(volume).connect(c.destination);
  }
  return chain;
}
function play(notes: Note[]) {
  if (typeof window === "undefined" || isMuted()) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const dest = output(ctx);
    const now = ctx.currentTime;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = n.type ?? "sine";
      const start = now + n.at;
      const end = start + n.dur;
      osc.frequency.setValueAtTime(n.f, start);
      if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, end);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(n.gain ?? 0.12, start + Math.min(n.attack ?? 0.02, n.dur / 2));
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(g).connect(dest);
      osc.start(start);
      osc.stop(end + 0.02);
    }
  } catch {
    // Audio is optional.
  }
}

// Notes (Hz). Kept low and mostly major-pentatonic so nothing clashes or shrieks.
const N = { G3: 196, C4: 262, D4: 294, E4: 330, G4: 392, A4: 440, C5: 523, E5: 659, G5: 784 };

export const sfx = {
  /** A soft two-note "bloop" upward. */
  correct: () => play([{ f: N.G4, at: 0, dur: 0.16 }, { f: N.C5, at: 0.09, dur: 0.26 }]),
  /** A gentle rising arpeggio for rare finds. */
  rare: () =>
    play([
      { f: N.G4, at: 0, dur: 0.18 },
      { f: N.C5, at: 0.1, dur: 0.18 },
      { f: N.E5, at: 0.2, dur: 0.4, gain: 0.13 },
      { f: N.C4, at: 0.2, dur: 0.4, gain: 0.07 },
    ]),
  /** A low, dull "bonk" that slides down. */
  wrong: () => play([{ f: 200, to: 150, at: 0, dur: 0.2, gain: 0.13, attack: 0.01 }]),
  /** Two soft, low taps. */
  duplicate: () =>
    play([
      { f: N.D4, at: 0, dur: 0.1, type: "triangle", gain: 0.1 },
      { f: N.D4, at: 0.12, dur: 0.12, type: "triangle", gain: 0.08 },
    ]),
  /** A quiet wooden "tock" for the last seconds. */
  tick: () => play([{ f: 440, to: 330, at: 0, dur: 0.07, gain: 0.05, attack: 0.005 }]),
  /** A single soft step down: someone passed on the prompt. */
  pass: () => play([{ f: N.A4, to: N.E4, at: 0, dur: 0.16, gain: 0.08, attack: 0.01 }]),
  /** A mellow two-note chime: it's your turn. */
  yourTurn: () => play([{ f: N.E4, at: 0, dur: 0.14 }, { f: N.A4, at: 0.1, dur: 0.24 }]),
  /** A soft descending sigh. */
  lifeLost: () =>
    play([
      { f: N.E4, at: 0, dur: 0.18, type: "triangle", gain: 0.1 },
      { f: N.C4, at: 0.14, dur: 0.2, type: "triangle", gain: 0.1 },
      { f: N.G3, at: 0.28, dur: 0.35, type: "triangle", gain: 0.1 },
    ]),
  /** Hyper Beam: a smooth downward whoosh with a low thump underneath. */
  hyperBeam: () =>
    play([
      { f: 700, to: 120, at: 0, dur: 0.55, type: "triangle", gain: 0.09, attack: 0.05 },
      { f: 70, to: 40, at: 0.15, dur: 0.5, gain: 0.22, attack: 0.03 },
    ]),
  /** Jirachi's blessing: a soft, shimmering rise that settles on a held chord. */
  bless: () =>
    play([
      { f: N.G4, at: 0, dur: 0.3, attack: 0.05, gain: 0.07 },
      { f: N.C5, at: 0.14, dur: 0.3, attack: 0.05, gain: 0.08 },
      { f: N.E5, at: 0.28, dur: 0.35, attack: 0.05, gain: 0.08 },
      { f: N.G5, at: 0.42, dur: 0.9, attack: 0.08, gain: 0.09 },
      { f: N.C5, at: 0.42, dur: 0.9, attack: 0.08, gain: 0.06 },
      { f: N.E5, at: 0.42, dur: 0.9, attack: 0.08, gain: 0.05 },
    ]),
  /** A warm major arpeggio with a held final chord. */
  win: () =>
    play([
      { f: N.C4, at: 0, dur: 0.2 },
      { f: N.E4, at: 0.14, dur: 0.2 },
      { f: N.G4, at: 0.28, dur: 0.2 },
      { f: N.C5, at: 0.42, dur: 0.7, gain: 0.12 },
      { f: N.E4, at: 0.42, dur: 0.7, gain: 0.07 },
      { f: N.G4, at: 0.42, dur: 0.7, gain: 0.07 },
    ]),
};