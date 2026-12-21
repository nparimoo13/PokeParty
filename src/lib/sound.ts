"use client";

import { useEffect, useSyncExternalStore } from "react";
import { LOFI_TRACKS, nextLofiIndex, type LofiTrack } from "./lofi";
import { NIGHT_LOFI } from "./nightLofi";
import type { Phase } from "@/shared/protocol";

/** Synthesized SFX plus a YouTube night-lofi bed (OGA MP3s as fallback). Mute, volume, prefers-reduced-motion. */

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
  rain: GainNode;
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
      musicFilter.frequency.value = 2200;
      musicFilter.Q.value = 0.4;
      const music = ctx.createGain();
      music.gain.value = 0;
      music.connect(musicFilter).connect(master);

      const rain = ctx.createGain();
      rain.gain.value = 0;
      rain.connect(master);

      graph = { ctx, master, sfx, music, rain };
    }
    if (ctx.state === "suspended") void ctx.resume();
    return graph;
  } catch {
    return null;
  }
}

let gestured = false;

/** Call from a click/tap so the city bed can start after navigation. */
export function unlockAudio() {
  gestured = true;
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

export type MusicBed = "city" | "tense";
export type { LofiTrack };
export { LOFI_TRACKS, NIGHT_LOFI };

export type NowPlaying = {
  title: string;
  artist: string;
  page: string;
  source: "youtube" | "lofi";
};

export type YouTubeBedPlayer = {
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  unMute: () => void;
  setVolume: (n: number) => void;
};

/** Heartbeat ostinato under the last three seconds of a turn. */
export const TENSE_BPM = 150;
export const TENSE_BEATS = 2;

export function tenseLoopSeconds() {
  return (60 / TENSE_BPM) * TENSE_BEATS;
}

export function musicBedFor(opts: {
  phase: Phase | string;
  secondsLeft?: number | null;
  reducedMotion: boolean;
}): MusicBed | null {
  if (opts.reducedMotion) return null;
  if (opts.phase === "turn" && opts.secondsLeft != null && opts.secondsLeft > 0 && opts.secondsLeft <= 3) {
    return "tense";
  }
  return "city";
}

// Notes (Hz). Kept low and mostly major-pentatonic so nothing clashes or shrieks.
const N = {
  C2: 65.4,
  D2: 73.4,
  E2: 82.4,
  F2: 87.3,
  G2: 98,
  A2: 110,
  B2: 123.5,
  C3: 130.8,
  D3: 146.8,
  E3: 164.8,
  F3: 174.6,
  G3: 196,
  Ab3: 207.7,
  A3: 220,
  B3: 246.9,
  C4: 262,
  D4: 294,
  Eb4: 311.1,
  E4: 330,
  F4: 349.2,
  G4: 392,
  A4: 440,
  B4: 493.9,
  C5: 523,
  D5: 587,
  E5: 659,
  G5: 784,
};

const MUSIC_GAIN = { city: 0, tense: 0.62 };
const RAIN_GAIN = { city: 0.14, tense: 0.06 };

const holds: Record<MusicBed, number> = { city: 0, tense: 0 };

let wantedBed: MusicBed | null = null;
let playingBed: MusicBed | null = null;
let bedGen = 0;
let bedTimer: number | null = null;
let nextLoopAt = 0;
let unlockArmed = false;
let rainSource: AudioBufferSourceNode | null = null;
let player: HTMLAudioElement | null = null;
let trackIndex = 0;
let ytPlayer: YouTubeBedPlayer | null = null;
let ytFailed = false;
const nowPlayingListeners = new Set<() => void>();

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

function fadeRain(level: number, seconds: number) {
  if (!graph) return;
  const now = graph.ctx.currentTime;
  graph.rain.gain.cancelScheduledValues(now);
  graph.rain.gain.setValueAtTime(Math.max(0.0001, graph.rain.gain.value), now);
  graph.rain.gain.linearRampToValueAtTime(Math.max(0.0001, level), now + seconds);
}

function fillBrown(data: Float32Array, step: number) {
  let prev = 0;
  for (let i = 0; i < data.length; i++) {
    prev = (prev + (Math.random() * 2 - 1) * step) * 0.985;
    data[i] = prev;
  }
}

function ensureRain() {
  const g = ensureGraph();
  if (!g || rainSource) return;
  const seconds = 4;
  const rate = g.ctx.sampleRate;
  const buf = g.ctx.createBuffer(2, Math.floor(rate * seconds), rate);
  fillBrown(buf.getChannelData(0), 0.018);
  fillBrown(buf.getChannelData(1), 0.02);
  const src = g.ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const hp = g.ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 400;
  const lp = g.ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 6800;
  const peak = g.ctx.createBiquadFilter();
  peak.type = "peaking";
  peak.frequency.value = 2400;
  peak.Q.value = 0.7;
  peak.gain.value = 4;
  src.connect(hp).connect(lp).connect(peak).connect(g.rain);
  src.start();
  rainSource = src;
}

function stopScheduler() {
  bedGen += 1;
  if (bedTimer != null) {
    window.clearTimeout(bedTimer);
    bedTimer = null;
  }
  playingBed = null;
}

function resolveWanted(): MusicBed | null {
  if (holds.tense > 0) return "tense";
  if (holds.city > 0) return "city";
  return null;
}

const YOUTUBE_NOW_PLAYING: NowPlaying = {
  title: NIGHT_LOFI.title,
  artist: NIGHT_LOFI.artist,
  page: NIGHT_LOFI.page,
  source: "youtube",
};

const LOFI_NOW_PLAYING: NowPlaying[] = LOFI_TRACKS.map((t) => ({
  title: t.title,
  artist: t.artist,
  page: t.page,
  source: "lofi" as const,
}));

export function getNowPlaying(): NowPlaying {
  if (ytFailed) return LOFI_NOW_PLAYING[trackIndex]!;
  return YOUTUBE_NOW_PLAYING;
}

export function useNowPlaying(): NowPlaying {
  return useSyncExternalStore(
    (cb) => {
      nowPlayingListeners.add(cb);
      return () => nowPlayingListeners.delete(cb);
    },
    getNowPlaying,
    () => YOUTUBE_NOW_PLAYING,
  );
}

export function youtubeBedFailed() {
  return ytFailed;
}

export function useYouTubeBedFailed() {
  return useSyncExternalStore(
    (cb) => {
      nowPlayingListeners.add(cb);
      return () => nowPlayingListeners.delete(cb);
    },
    youtubeBedFailed,
    () => false,
  );
}

function notifyNowPlaying() {
  nowPlayingListeners.forEach((l) => l());
}

/** Visible IFrame player from YouTubeRadio. Null on unmount; failYouTubeBed on error. */
export function attachYouTubePlayer(p: YouTubeBedPlayer | null) {
  ytPlayer = p;
  if (p) {
    ytFailed = false;
    player?.pause();
  }
  notifyNowPlaying();
  syncBedPlayback();
}

export function failYouTubeBed() {
  ytPlayer = null;
  ytFailed = true;
  notifyNowPlaying();
  syncBedPlayback();
}

function playlistVolume() {
  if (isMuted() || getVolume() === 0) return 0;
  const base = getVolume() * 0.5;
  return wantedBed === "tense" ? base * 0.2 : base;
}

function youtubeVolume() {
  if (isMuted() || getVolume() === 0) return 0;
  const base = Math.round(getVolume() * 100);
  return wantedBed === "tense" ? Math.round(base * 0.2) : base;
}

function ensurePlayer(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (player) return player;
  player = new Audio(LOFI_TRACKS[trackIndex]!.src);
  player.preload = "auto";
  player.addEventListener("ended", () => skipLofiTrack(1));
  return player;
}

export function skipLofiTrack(delta = 1) {
  trackIndex = nextLofiIndex(trackIndex, delta);
  notifyNowPlaying();
  const p = ensurePlayer();
  if (!p) return;
  p.src = LOFI_TRACKS[trackIndex]!.src;
  p.volume = playlistVolume();
  if (playlistVolume() > 0 && wantedBed && !prefersReducedMotion()) {
    void p.play().catch(() => armUnlock());
  }
}

function syncYouTube() {
  if (!ytPlayer) return false;
  const vol = youtubeVolume();
  const silent = vol === 0 || prefersReducedMotion() || !wantedBed;
  try {
    ytPlayer.setVolume(vol);
    if (silent) {
      ytPlayer.mute();
      ytPlayer.pauseVideo();
    } else if (gestured) {
      ytPlayer.unMute();
      ytPlayer.playVideo();
    } else {
      // Muted autoplay is allowed without a gesture; unmute on the first tap.
      ytPlayer.mute();
      ytPlayer.playVideo();
    }
  } catch {
    return false;
  }
  return true;
}

function syncPlaylist() {
  if (syncYouTube()) {
    player?.pause();
    return;
  }
  if (!ytFailed) {
    player?.pause();
    return;
  }
  const p = ensurePlayer();
  if (!p) return;
  const vol = playlistVolume();
  p.volume = vol;
  const silent = vol === 0 || prefersReducedMotion() || !wantedBed;
  if (silent) {
    p.pause();
    return;
  }
  if (p.paused) void p.play().catch(() => armUnlock());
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
  if (!g || id !== "tense") return;
  playOn(g.music, tenseNotes(), t0);
}

function startScheduler(id: MusicBed) {
  const g = ensureGraph();
  if (!g) {
    armUnlock();
    return;
  }
  if (playingBed === id && (id === "city" || bedTimer != null)) {
    fadeRain(RAIN_GAIN[id], 0.4);
    fadeMusic(MUSIC_GAIN[id], 0.2);
    return;
  }
  stopScheduler();
  playingBed = id;
  fadeRain(RAIN_GAIN[id], 0.4);
  fadeMusic(MUSIC_GAIN[id], id === "tense" ? 0.08 : 0.25);
  if (id !== "tense") return;
  const myGen = bedGen;
  const loop = tenseLoopSeconds();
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
  wantedBed = resolveWanted();
  const silent = isMuted() || getVolume() === 0 || prefersReducedMotion() || !wantedBed;
  document.documentElement.dataset.music = wantedBed ?? "";
  if (!document.documentElement.dataset.music) delete document.documentElement.dataset.music;
  if (silent) {
    if (playingBed) fadeMusic(0.0001, 0.12);
    fadeRain(0.0001, 0.2);
    stopScheduler();
    syncPlaylist();
    return;
  }
  fadeRain(0.0001, 0.2);
  startScheduler(wantedBed!);
  syncPlaylist();
}

export function setMusicBed(bed: MusicBed | null) {
  holds.city = 0;
  holds.tense = 0;
  if (bed) holds[bed] = 1;
  if (bed) armUnlock();
  if (!bed) {
    fadeMusic(0.0001, 0.16);
    fadeRain(0.0001, 0.2);
    stopScheduler();
    wantedBed = null;
    syncPlaylist();
    return;
  }
  syncBedPlayback();
}

/** Drive a looping bed for as long as the component is mounted. Multiple callers stack. */
export function useMusicBed(bed: MusicBed | null) {
  const reduced = useReducedMotion();
  const next = reduced ? null : bed;
  useEffect(() => {
    if (!next) return;
    holds[next] += 1;
    armUnlock();
    syncBedPlayback();
    return () => {
      holds[next] = Math.max(0, holds[next] - 1);
      syncBedPlayback();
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
