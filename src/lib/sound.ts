"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Phase } from "@/shared/protocol";

/** Tiny synthesized SFX and beds (no audio files). Mute, volume, and prefers-reduced-motion. */

const MUTE_KEY = "pokeparty:muted";
const VOL_KEY = "pokeparty:volume";
const DEFAULT_VOLUME = 0.7;
const listeners = new Set<() => void>();

let ctx: AudioContext | null = null;

function isMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function clampVolume(n: number) {
  if (!Number.isFinite(n)) return DEFAULT_VOLUME;
  return Math.min(1, Math.max(0, Math.round(n * 100) / 100));
}

export function getVolume() {
  try {
    const raw = localStorage.getItem(VOL_KEY);
    if (raw == null) return DEFAULT_VOLUME;
    return clampVolume(Number(raw));
  } catch {
    return DEFAULT_VOLUME;
  }
}

function notify() {
  listeners.forEach((l) => l());
}

export function setMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {}
  applyMasterGain();
  syncBedPlayback();
  notify();
}

export function setVolume(volume: number) {
  const v = clampVolume(volume);
  try {
    localStorage.setItem(VOL_KEY, String(v));
  } catch {}
  if (v > 0 && isMuted()) {
    try {
      localStorage.setItem(MUTE_KEY, "0");
    } catch {}
  }
  if (v === 0 && !isMuted()) {
    try {
      localStorage.setItem(MUTE_KEY, "1");
    } catch {}
  }
  applyMasterGain();
  syncBedPlayback();
  notify();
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

export function useVolume() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getVolume,
    () => DEFAULT_VOLUME,
  );
}

export function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useReducedMotion() {
  return useSyncExternalStore(
    (cb) => {
      if (typeof window === "undefined") return () => {};
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    prefersReducedMotion,
    () => false,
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

type Graph = {
  ctx: AudioContext;
  master: GainNode;
  sfx: BiquadFilterNode;
  music: GainNode;
};

let graph: Graph | null = null;

function masterLevel() {
  return isMuted() ? 0 : getVolume();
}

function applyMasterGain() {
  if (!graph) return;
  const now = graph.ctx.currentTime;
  graph.master.gain.cancelScheduledValues(now);
  graph.master.gain.setValueAtTime(graph.master.gain.value, now);
  graph.master.gain.linearRampToValueAtTime(masterLevel(), now + 0.04);
}

function ensureGraph(): Graph | null {
  if (typeof window === "undefined") return null;
  try {
    ctx ??= new AudioContext();
    if (!graph) {
      const master = ctx.createGain();
      master.gain.value = masterLevel();
      master.connect(ctx.destination);

      const sfx = ctx.createBiquadFilter();
      sfx.type = "lowpass";
      sfx.frequency.value = 1800;
      sfx.Q.value = 0.4;
      sfx.connect(master);

      const musicFilter = ctx.createBiquadFilter();
      musicFilter.type = "lowpass";
      musicFilter.frequency.value = 1400;
      musicFilter.Q.value = 0.45;
      const music = ctx.createGain();
      music.gain.value = 0;
      music.connect(musicFilter).connect(master);

      graph = { ctx, master, sfx, music };
    }
    if (ctx.state === "suspended") void ctx.resume();
    return graph;
  } catch {
    return null;
  }
}

/** Call from a click/tap so lobby music can start after navigation. */
export function unlockAudio() {
  ensureGraph();
}

function playOn(dest: AudioNode, notes: Note[], t0?: number) {
  const g = ensureGraph();
  if (!g) return;
  const now = t0 ?? g.ctx.currentTime;
  for (const n of notes) {
    const osc = g.ctx.createOscillator();
    const gain = g.ctx.createGain();
    osc.type = n.type ?? "sine";
    const start = now + n.at;
    const end = start + n.dur;
    osc.frequency.setValueAtTime(n.f, start);
    if (n.to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, n.to), end);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(n.gain ?? 0.12, start + Math.min(n.attack ?? 0.02, n.dur / 2));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(dest);
    osc.start(start);
    osc.stop(end + 0.02);
  }
}

function play(notes: Note[]) {
  if (typeof window === "undefined" || isMuted()) return;
  const g = ensureGraph();
  if (!g) return;
  try {
    playOn(g.sfx, notes);
  } catch {
    // Audio is optional.
  }
}

export type MusicBed = "lobby" | "tense";

/** Original 8-bar town loop (~108 BPM). Not a Pokémon OST transcription. */
export const LOBBY_BPM = 108;
export const LOBBY_BARS = 8;
/** Heartbeat ostinato under the last three seconds of a turn. */
export const TENSE_BPM = 150;
export const TENSE_BEATS = 2;

export function lobbyLoopSeconds() {
  return (60 / LOBBY_BPM) * 4 * LOBBY_BARS;
}

export function tenseLoopSeconds() {
  return (60 / TENSE_BPM) * TENSE_BEATS;
}

export function musicBedFor(opts: {
  phase: Phase | string;
  secondsLeft?: number | null;
  reducedMotion: boolean;
}): MusicBed | null {
  if (opts.reducedMotion) return null;
  if (opts.phase === "lobby") return "lobby";
  if (opts.phase === "turn" && opts.secondsLeft != null && opts.secondsLeft > 0 && opts.secondsLeft <= 3) {
    return "tense";
  }
  return null;
}

// Notes (Hz). Kept low and mostly major-pentatonic so nothing clashes or shrieks.
const N = {
  C2: 65.4,
  E2: 82.4,
  F2: 87.3,
  G2: 98,
  A2: 110,
  C3: 130.8,
  E3: 164.8,
  G3: 196,
  Ab3: 207.7,
  A3: 220,
  C4: 262,
  D4: 294,
  Eb4: 311.1,
  E4: 330,
  G4: 392,
  A4: 440,
  C5: 523,
  D5: 587,
  E5: 659,
  G5: 784,
};

const MUSIC_GAIN = { lobby: 0.42, tense: 0.62 };

let wantedBed: MusicBed | null = null;
let playingBed: MusicBed | null = null;
let bedGen = 0;
let bedTimer: number | null = null;
let nextLoopAt = 0;
let unlockArmed = false;

function armUnlock() {
  if (unlockArmed || typeof window === "undefined") return;
  unlockArmed = true;
  const once = () => {
    window.removeEventListener("pointerdown", once, true);
    window.removeEventListener("keydown", once, true);
    unlockAudio();
    syncBedPlayback();
  };
  window.addEventListener("pointerdown", once, true);
  window.addEventListener("keydown", once, true);
}

function fadeMusic(level: number, seconds: number) {
  if (!graph) return;
  const now = graph.ctx.currentTime;
  graph.music.gain.cancelScheduledValues(now);
  graph.music.gain.setValueAtTime(Math.max(0.0001, graph.music.gain.value), now);
  graph.music.gain.linearRampToValueAtTime(Math.max(0.0001, level), now + seconds);
}

function stopScheduler() {
  bedGen += 1;
  if (bedTimer != null) {
    window.clearTimeout(bedTimer);
    bedTimer = null;
  }
  playingBed = null;
}

function lobbyNotes(): Note[] {
  const beat = 60 / LOBBY_BPM;
  const notes: Note[] = [];
  const melody = [
    N.E4, N.G4, N.C5, N.G4, N.E5, N.D5, N.C5, N.G4, N.D4, N.E4, N.G4, N.A4, N.G4, N.E4, N.D4, N.C4, N.A4, N.C5, N.E5,
    N.C5, N.A4, N.G4, N.E4, N.G4, N.D4, N.E4, N.G4, N.A4, N.G4, N.D5, N.E4, N.C4,
  ];
  melody.forEach((f, i) => {
    notes.push({ f, at: i * beat, dur: beat * 0.82, type: "triangle", gain: 0.05, attack: 0.025 });
  });
  const bass: { f: number; at: number; beats: number }[] = [
    { f: N.C2, at: 0, beats: 8 },
    { f: N.G2, at: 8, beats: 8 },
    { f: N.A2, at: 16, beats: 8 },
    { f: N.F2, at: 24, beats: 4 },
    { f: N.G2, at: 28, beats: 4 },
  ];
  for (const b of bass) {
    notes.push({ f: b.f, at: b.at * beat, dur: b.beats * beat * 0.96, gain: 0.09, attack: 0.04 });
    notes.push({ f: b.f * 2, at: b.at * beat, dur: b.beats * beat * 0.96, type: "triangle", gain: 0.03, attack: 0.05 });
  }
  notes.push({ f: N.C3, at: 0, dur: beat * 8, type: "triangle", gain: 0.025, attack: 0.2 });
  notes.push({ f: N.E3, at: 0, dur: beat * 8, type: "triangle", gain: 0.02, attack: 0.2 });
  notes.push({ f: N.A2, at: beat * 16, dur: beat * 8, type: "triangle", gain: 0.025, attack: 0.2 });
  notes.push({ f: N.C3, at: beat * 16, dur: beat * 8, type: "triangle", gain: 0.02, attack: 0.2 });
  for (let i = 0; i < LOBBY_BARS * 4; i++) {
    notes.push({
      f: 880,
      at: (i + 0.5) * beat,
      dur: 0.04,
      type: "triangle",
      gain: i % 2 === 1 ? 0.016 : 0.01,
      attack: 0.005,
    });
  }
  return notes;
}

function tenseNotes(): Note[] {
  const beat = 60 / TENSE_BPM;
  const notes: Note[] = [
    { f: 58, to: 42, at: 0, dur: 0.14, gain: 0.2, attack: 0.008 },
    { f: 58, to: 40, at: 0.18, dur: 0.12, gain: 0.16, attack: 0.008 },
    { f: N.G3, at: 0, dur: beat * 0.45, type: "triangle", gain: 0.07, attack: 0.01 },
    { f: N.Ab3, at: beat * 0.5, dur: beat * 0.45, type: "triangle", gain: 0.07, attack: 0.01 },
    { f: N.G3, at: beat, dur: beat * 0.45, type: "triangle", gain: 0.07, attack: 0.01 },
    { f: N.Ab3, at: beat * 1.5, dur: beat * 0.45, type: "triangle", gain: 0.07, attack: 0.01 },
    { f: N.Eb4, at: 0, dur: 0.08, type: "triangle", gain: 0.04, attack: 0.005 },
    { f: N.Eb4, at: beat, dur: 0.08, type: "triangle", gain: 0.04, attack: 0.005 },
  ];
  return notes;
}

function scheduleBed(id: MusicBed, t0: number) {
  const g = graph;
  if (!g) return;
  playOn(g.music, id === "lobby" ? lobbyNotes() : tenseNotes(), t0);
}

function startScheduler(id: MusicBed) {
  const g = ensureGraph();
  if (!g) {
    armUnlock();
    return;
  }
  const loop = id === "lobby" ? lobbyLoopSeconds() : tenseLoopSeconds();
  if (playingBed === id && bedTimer != null) return;
  stopScheduler();
  playingBed = id;
  const myGen = bedGen;
  fadeMusic(MUSIC_GAIN[id], id === "tense" ? 0.08 : 0.22);
  nextLoopAt = g.ctx.currentTime + 0.02;
  const tick = () => {
    if (bedGen !== myGen || wantedBed !== id) return;
    const now = g.ctx.currentTime;
    while (nextLoopAt < now + 0.28) {
      scheduleBed(id, nextLoopAt);
      nextLoopAt += loop;
    }
    bedTimer = window.setTimeout(tick, 90);
  };
  tick();
}

function syncBedPlayback() {
  const silent = isMuted() || getVolume() === 0 || prefersReducedMotion() || !wantedBed;
  if (silent) {
    if (playingBed) fadeMusic(0.0001, 0.12);
    stopScheduler();
    return;
  }
  startScheduler(wantedBed!);
}

export function setMusicBed(bed: MusicBed | null) {
  wantedBed = bed;
  if (bed) armUnlock();
  if (!bed) {
    fadeMusic(0.0001, 0.16);
    stopScheduler();
    return;
  }
  syncBedPlayback();
}

/** Drive a looping bed for as long as the component is mounted. */
export function useMusicBed(bed: MusicBed | null) {
  const reduced = useReducedMotion();
  const next = reduced ? null : bed;
  useEffect(() => {
    setMusicBed(next);
    if (next) document.documentElement.dataset.music = next;
    else delete document.documentElement.dataset.music;
    return () => {
      setMusicBed(null);
      delete document.documentElement.dataset.music;
    };
  }, [next]);
}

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
  /** A short fanfare sting when someone lands an ultra-rare. Bigger than rare(), not as long as win(). */
  ultra: () =>
    play([
      { f: N.C5, at: 0, dur: 0.1, gain: 0.1 },
      { f: N.E5, at: 0.07, dur: 0.1, gain: 0.11 },
      { f: N.G5, at: 0.14, dur: 0.12, gain: 0.13 },
      { f: N.G5, at: 0.26, dur: 0.55, gain: 0.15, attack: 0.01 },
      { f: N.E5, at: 0.26, dur: 0.55, gain: 0.09, attack: 0.01 },
      { f: N.C5, at: 0.26, dur: 0.55, gain: 0.08, attack: 0.01 },
      { f: N.C4, at: 0.26, dur: 0.5, gain: 0.08, attack: 0.01 },
      { f: 1047, at: 0.32, dur: 0.18, type: "triangle", gain: 0.07, attack: 0.008 },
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
