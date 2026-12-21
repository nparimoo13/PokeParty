import { randomBytes } from "node:crypto";
import type { Dataset, Entity } from "../src/engine/dataset";
import { judgeAnswer } from "../src/engine/matcher";
import { generatePrompt, scoreAnswer, type Prompt } from "../src/engine/prompts/generate";
import {
  ALL_CATEGORY_IDS,
  DIFFICULTY_CATEGORIES,
  MAX_GEN,
  MIN_GEN,
  isDifficultyId,
  type CategoryId,
} from "../src/shared/categories";
import {
  promptQuota,
  BLESSING_THRESHOLD,
  MISSES_PER_PROMPT,
  DEFAULT_SETTINGS,
  MAX_BONUS_LIVES,
  MAX_PLAYERS,
  MAX_SPECTATORS,
  MIN_PLAYERS,
  REJOIN_GRACE_MS,
  SETTING_LIMITS,
  sanitizeNickname,
  type BotKind,
  type GameEvent,
  type GameResults,
  type Phase,
  type PublicPlayer,
  type RoomState,
  type Settings,
  type WallEntry,
} from "../src/shared/protocol";
import { claimMascot, isMascotId, type MascotId } from "../src/shared/mascots";
import { BOT_NAMES, planTurn } from "./bots";
import type { UsageStore } from "./usage";

/** First prompt of a game: long enough for everyone to read it before turns start. */
export const INTRO_MS = 10_000;
/** Shorter "get ready" when a timeout rotates in a fresh prompt mid-game. */
export const ROTATE_INTRO_MS = 2000;
export const ROUND_OVER_MS = 3500;
/** Pause after a timeout so everyone sees the heart break before the next turn. */
export const TIMEOUT_BEAT_MS = 1200;
/** Pause after the last player skips, so everyone sees it before the fresh prompt arrives. */
export const SKIP_BEAT_MS = 900;
/** How long a picky bot "reads" a prompt before skipping it. */
const PICKY_DELAY_MS = 900;
/** Extra time the server allows past the displayed deadline to absorb network latency. */
export const LATENCY_GRACE_MS = 300;
const MIN_SUBMIT_INTERVAL_MS = 120;
const RECENT_PROMPTS = 40;

export interface RoomIO {
  broadcastState(room: Room): void;
  emit(event: GameEvent, toPlayerId?: string): void;
}

export class RoomError extends Error {}

type Player = PublicPlayer & {
  token: string;
  disconnectedAt: number | null;
  graceTimer: ReturnType<typeof setTimeout> | null;
  eliminatedOrder: number | null;
  best: WallEntry | null;
  lastSubmitAt: number;
  /** Left mid-game (or the rejoin window ran out): kept for standings, can't rejoin. */
  left: boolean;
};

type Spectator = {
  id: string;
  token: string;
  nickname: string;
  connected: boolean;
  disconnectedAt: number | null;
  graceTimer: ReturnType<typeof setTimeout> | null;
};

type Deps = { ds: Dataset; io: RoomIO; usage?: UsageStore; rng?: () => number };

const clamp = (n: unknown, lo: number, hi: number, fallback: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback;

export class Room {
  readonly players: Player[] = [];
  readonly spectators: Spectator[] = [];
  hostId = "";
  phase: Phase = "lobby";
  settings: Settings = structuredClone(DEFAULT_SETTINGS);
  round = 0;
  lastActivity = Date.now();

  private prompt: Prompt | null = null;
  private used = new Set<string>();
  private wall: WallEntry[] = [];
  /** Players who have skipped the current prompt (only possible while nobody has answered it). */
  private skipped = new Set<string>();
  /** How many turns have run out of time on the current prompt. */
  private misses = 0;
  /** After a first miss: the players who still get a turn on this prompt (the one who missed does not). */
  private goRound: Set<string> | null = null;
  private gameAnswers: WallEntry[] = [];
  private turnPlayerId: string | null = null;
  private lastTurnPlayerId: string | null = null;
  private turnEndsAt = 0;
  private turnDurationMs = 0;
  private phaseEndsAt: number | null = null;
  private phaseDurationMs: number | null = null;
  private seq = 0;
  private eliminations = 0;
  private recentPrompts: string[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private results: GameResults | null = null;
  /** Who asked for a rematch on the results screen. */
  private rematchAsks = new Set<string>();
  /** Bumped for every turn so a bot's queued steps can tell they've gone stale. */
  private turnSeq = 0;
  private botTimers: ReturnType<typeof setTimeout>[] = [];

  constructor(
    readonly code: string,
    private deps: Deps,
  ) {}

  // --- Membership ---------------------------------------------------------

  /**
   * Join or rejoin. A matching token always reattaches; otherwise a disconnected player
   * with the same nickname can reclaim their seat during the grace period.
   */
  join(rawNickname: string, token?: string, preferredMascot?: string): Player | Spectator {
    const nickname = sanitizeNickname(rawNickname);
    const byToken = token
      ? (this.players.find((p) => p.token === token && !p.left) ?? this.spectators.find((s) => s.token === token))
      : undefined;
    if (byToken) {
      this.markConnected(byToken);
      return byToken;
    }
    if (!nickname) throw new RoomError("Pick a nickname first.");

    const samePlayer = this.players.find((p) => p.nickname.toLowerCase() === nickname.toLowerCase());
    if (samePlayer && !samePlayer.left) {
      if (samePlayer.connected) throw new RoomError("That nickname is taken in this room.");
      this.markConnected(samePlayer);
      return samePlayer;
    }
    if (samePlayer?.left) throw new RoomError("That nickname is taken in this room.");

    const sameSpec = this.spectators.find((s) => s.nickname.toLowerCase() === nickname.toLowerCase());
    if (sameSpec) {
      if (sameSpec.connected) throw new RoomError("That nickname is taken in this room.");
      this.markConnected(sameSpec);
      return sameSpec;
    }

    if (this.phase === "lobby") {
      if (this.players.length >= MAX_PLAYERS) throw new RoomError(`This room is full (${MAX_PLAYERS} players).`);
      const player: Player = {
        id: randomBytes(6).toString("hex"),
        token: randomBytes(16).toString("hex"),
        nickname,
        bot: null,
        mascot: this.nextMascot(preferredMascot),
        ready: !this.hostId,
        connected: true,
        lives: this.settings.lives,
        points: 0,
        blessing: 0,
        answers: 0,
        eliminated: false,
        disconnectedAt: null,
        graceTimer: null,
        eliminatedOrder: null,
        best: null,
        lastSubmitAt: 0,
        left: false,
      };
      this.players.push(player);
      if (!this.hostId) this.hostId = player.id;
      this.changed();
      return player;
    }

    if (this.spectators.length >= MAX_SPECTATORS) {
      throw new RoomError("This game is packed. Hang on and join the next lobby.");
    }
    const spectator: Spectator = {
      id: randomBytes(6).toString("hex"),
      token: randomBytes(16).toString("hex"),
      nickname,
      connected: true,
      disconnectedAt: null,
      graceTimer: null,
    };
    this.spectators.push(spectator);
    this.changed();
    return spectator;
  }

  disconnect(playerId: string) {
    const spec = this.spectators.find((s) => s.id === playerId);
    if (spec) {
      if (!spec.connected) return;
      spec.connected = false;
      spec.disconnectedAt = Date.now();
      spec.graceTimer = setTimeout(() => this.remove(spec.id), REJOIN_GRACE_MS);
      this.changed();
      return;
    }
    const p = this.player(playerId);
    if (!p || !p.connected) return;
    p.connected = false;
    p.disconnectedAt = Date.now();
    p.graceTimer = setTimeout(() => this.remove(p.id), REJOIN_GRACE_MS);
    if (this.hostId === p.id) this.reassignHost();
    if (this.phase === "turn" && this.turnPlayerId === p.id) {
      this.deps.io.emit({ type: "skipped", playerId: p.id });
      this.turnPlayerId = null;
      this.nextTurn();
      return;
    }
    this.changed();
  }

  /** Leave for good (explicit leave, or the rejoin window ran out). */
  remove(playerId: string) {
    const specIdx = this.spectators.findIndex((s) => s.id === playerId);
    if (specIdx >= 0) {
      const spec = this.spectators[specIdx];
      if (spec.graceTimer) clearTimeout(spec.graceTimer);
      this.spectators.splice(specIdx, 1);
      this.rematchAsks.delete(playerId);
      this.changed();
      return;
    }
    const idx = this.players.findIndex((p) => p.id === playerId);
    if (idx < 0) return;
    const p = this.players[idx];
    if (p.graceTimer) clearTimeout(p.graceTimer);
    p.graceTimer = null;
    p.connected = false;

    if (this.phase === "lobby" || this.phase === "gameOver") {
      this.players.splice(idx, 1);
      this.rematchAsks.delete(playerId);
    } else {
      p.left = true;
      if (!p.eliminated) {
        p.lives = 0;
        this.eliminate(p);
      }
    }
    if (this.hostId === p.id) this.reassignHost();

    if (this.phase !== "lobby" && this.phase !== "gameOver") {
      if (this.turnPlayerId === p.id) {
        this.turnPlayerId = null;
        this.nextTurn();
        return;
      }
      if (this.checkGameOver()) return;
    }
    if (this.phase === "lobby") this.promoteSpectators();
    this.changed();
  }

  /** Bots don't count: a room with only bots in it is an abandoned room. Spectators still occupy it. */
  isEmpty() {
    return !this.players.some((p) => !p.bot) && this.spectators.length === 0;
  }

  /** Everyone who can take a turn right now, bots included. */
  connectedCount() {
    return this.players.filter((p) => p.connected).length;
  }

  /** Real people currently connected. */
  humansConnected() {
    return this.players.filter((p) => p.connected && !p.bot).length;
  }

  // --- Host actions ---------------------------------------------------------

  /** Seat a server-run test player. Lobby only. */
  addBot(by: string, kind: BotKind) {
    if (by !== this.hostId) throw new RoomError("Only the host can add bots.");
    if (this.phase !== "lobby") throw new RoomError("Bots can only join in the lobby.");
    if (this.players.length >= MAX_PLAYERS) throw new RoomError(`This room is full (${MAX_PLAYERS} players).`);
    const taken = new Set(this.players.map((p) => p.nickname.toLowerCase()));
    const nickname =
      BOT_NAMES.find((n) => !taken.has(n.toLowerCase())) ??
      Array.from({ length: MAX_PLAYERS + 1 }, (_, i) => `Bot ${i + 1}`).find((n) => !taken.has(n.toLowerCase()))!;
    this.players.push({
      id: randomBytes(6).toString("hex"),
      token: randomBytes(16).toString("hex"),
      nickname,
      bot: kind,
      mascot: this.nextMascot(),
      ready: true,
      connected: true,
      lives: this.settings.lives,
      points: 0,
      blessing: 0,
      answers: 0,
      eliminated: false,
      disconnectedAt: null,
      graceTimer: null,
      eliminatedOrder: null,
      best: null,
      lastSubmitAt: 0,
      left: false,
    });
    this.changed();
  }

  removeBot(by: string, botId: string) {
    if (by !== this.hostId || this.phase !== "lobby") return;
    const idx = this.players.findIndex((p) => p.id === botId && p.bot);
    if (idx < 0) return;
    this.players.splice(idx, 1);
    this.changed();
  }

  /** Lobby only: mark yourself ready (or not) so the host can see checkmarks. */
  setReady(by: string, ready: boolean) {
    if (this.phase !== "lobby") throw new RoomError("Ready-up is for the lobby.");
    if (this.spectators.some((s) => s.id === by)) {
      throw new RoomError("You're watching. You'll sit when a seat opens.");
    }
    const p = this.player(by);
    if (!p) throw new RoomError("You're not in this room.");
    const next = Boolean(ready);
    if (p.ready === next) return;
    p.ready = next;
    this.changed();
  }

  /** Claim a free party Pokémon. Lobby only — once the game starts, that’s your guy. */
  setMascot(by: string, raw: string) {
    if (this.phase !== "lobby") throw new RoomError("You can pick a guy in the lobby.");
    if (!isMascotId(raw)) throw new RoomError("That's not a party Pokémon.");
    const p = this.player(by);
    if (!p) throw new RoomError("You're not in this room.");
    if (p.mascot === raw) return;
    if (this.players.some((o) => o.id !== by && o.mascot === raw)) {
      throw new RoomError("Someone already claimed that one.");
    }
    p.mascot = raw;
    this.changed();
  }

  updateSettings(by: string, patch: Partial<Settings>) {
    if (by !== this.hostId || this.phase !== "lobby") return;
    const s = this.settings;
    if (patch.turnSeconds !== undefined) {
      s.turnSeconds = clamp(patch.turnSeconds, SETTING_LIMITS.turnSeconds.min, SETTING_LIMITS.turnSeconds.max, s.turnSeconds);
    }
    if (patch.lives !== undefined) {
      s.lives = clamp(patch.lives, SETTING_LIMITS.lives.min, SETTING_LIMITS.lives.max, s.lives);
      for (const p of this.players) p.lives = s.lives;
    }
    if (patch.difficulty !== undefined && isDifficultyId(patch.difficulty)) {
      s.difficulty = patch.difficulty;
      // Switching difficulty also loads its default categories, unless the host sent their own set.
      if (!Array.isArray(patch.categories)) s.categories = [...DIFFICULTY_CATEGORIES[patch.difficulty]];
    }
    if (Array.isArray(patch.categories)) {
      const valid = patch.categories.filter((c): c is CategoryId => ALL_CATEGORY_IDS.includes(c as CategoryId));
      if (valid.length) s.categories = [...new Set(valid)];
    }
    if (patch.gens && typeof patch.gens === "object") {
      const min = clamp(patch.gens.min, MIN_GEN, MAX_GEN, s.gens.min);
      const max = clamp(patch.gens.max, MIN_GEN, MAX_GEN, s.gens.max);
      s.gens = { min: Math.min(min, max), max: Math.max(min, max) };
    }
    this.changed();
  }

  start(by: string) {
    if (by !== this.hostId) throw new RoomError("Only the host can start the game.");
    if (this.phase !== "lobby") throw new RoomError("The game has already started.");
    if (this.connectedCount() < MIN_PLAYERS) throw new RoomError(`Need at least ${MIN_PLAYERS} players to start.`);
    for (const p of this.players) {
      Object.assign(p, { lives: this.settings.lives, points: 0, blessing: 0, answers: 0, eliminated: false, eliminatedOrder: null, best: null });
    }
    this.round = 0;
    this.eliminations = 0;
    this.gameAnswers = [];
    this.results = null;
    const rng = this.deps.rng ?? Math.random;
    this.lastTurnPlayerId = this.players[Math.floor(rng() * this.players.length)]?.id ?? null;
    this.startRound();
  }

  playAgain(by: string) {
    if (by !== this.hostId || this.phase !== "gameOver") return;
    for (const p of [...this.players]) if (!p.connected) this.remove(p.id);
    for (const s of [...this.spectators]) if (!s.connected) this.remove(s.id);
    for (const p of this.players) {
      Object.assign(p, {
        lives: this.settings.lives,
        points: 0,
        blessing: 0,
        answers: 0,
        eliminated: false,
        eliminatedOrder: null,
        best: null,
        ready: Boolean(p.bot) || p.id === this.hostId,
      });
    }
    this.phase = "lobby";
    this.prompt = null;
    this.wall = [];
    this.used.clear();
    this.results = null;
    this.round = 0;
    this.rematchAsks.clear();
    this.promoteSpectators();
    this.changed();
  }

  /** Results only: guests (and spectators) ping the host instead of waiting in silence. */
  askRematch(by: string) {
    if (this.phase !== "gameOver") throw new RoomError("Ask for a rematch after the match.");
    if (by === this.hostId) throw new RoomError("You're the host — hit Play again.");
    const member = this.getMember(by);
    if (!member) throw new RoomError("You're not in this room.");
    if ("bot" in member && member.bot) return;
    if (this.rematchAsks.has(by)) return;
    this.rematchAsks.add(by);
    this.changed();
  }

  // --- Player actions -------------------------------------------------------

  submit(playerId: string, text: string) {
    const p = this.player(playerId);
    if (!p || this.phase !== "turn" || this.turnPlayerId !== playerId || !this.prompt) return;
    if (typeof text !== "string") return;
    const now = Date.now();
    if (now - p.lastSubmitAt < MIN_SUBMIT_INTERVAL_MS) return;
    if (now > this.turnEndsAt + LATENCY_GRACE_MS) return;
    p.lastSubmitAt = now;

    const verdict = judgeAnswer(this.deps.ds, this.prompt.key, text, this.used);
    if (verdict.status !== "accepted") {
      this.deps.io.emit({
        type: "attempt",
        playerId,
        input: verdict.input.slice(0, 40),
        status: verdict.status,
        name: "entity" in verdict ? verdict.entity.name : null,
      });
      return;
    }

    const entity = verdict.entity;
    const score = scoreAnswer(this.prompt, entity.id, this.deps.usage?.lookup);
    this.deps.usage?.record(entity.id);
    this.used.add(entity.id);
    const entry: WallEntry = {
      seq: ++this.seq,
      playerId,
      name: entity.name,
      sprite: entity.sprite,
      domain: entity.domain,
      points: score.points,
      tier: score.tier,
    };
    this.wall.push(entry);
    this.gameAnswers.push(entry);
    p.points += entry.points;
    p.blessing += entry.points;
    p.answers += 1;
    if (!p.best || entry.points > p.best.points) p.best = entry;
    this.deps.io.emit({ type: "accepted", entry });
    this.bless(p);
    this.turnPlayerId = null;
    if (this.used.size >= this.prompt.key.answers.size) this.roundOver("exhausted");
    else if (this.quotaMet()) this.roundOver("quota");
    else this.nextTurn();
  }

  /**
   * Skip the prompt you were dealt. Only allowed until someone answers it: a correct answer puts the
   * prompt in play. The turn passes to the next player (no life lost), and once every
   * active player has skipped, a fresh prompt replaces it.
   */
  pass(playerId: string) {
    const p = this.player(playerId);
    if (!p || this.phase !== "turn" || this.turnPlayerId !== playerId || !this.prompt) return;
    if (this.wall.length > 0 || this.skipped.has(playerId)) return;
    this.skipped.add(playerId);
    this.deps.io.emit({ type: "passed", playerId });
    this.turnPlayerId = null;
    this.nextTurn();
  }

  typing(playerId: string, text: string) {
    if (this.phase !== "turn" || this.turnPlayerId !== playerId || typeof text !== "string") return;
    this.deps.io.emit({ type: "typing", playerId, text: text.slice(0, 40) });
  }

  // --- Flow -----------------------------------------------------------------

  private startRound(introMs = INTRO_MS) {
    const ds = this.deps.ds;
    const rng = this.deps.rng ?? Math.random;
    const avoid = new Set(this.recentPrompts);
    const prompt =
      generatePrompt(ds, {
        categories: this.settings.categories,
        gens: this.settings.gens,
        difficulty: this.settings.difficulty,
        rng,
        avoid,
      }) ??
      generatePrompt(ds, { gens: this.settings.gens, difficulty: this.settings.difficulty, rng, avoid });
    if (!prompt) {
      this.endGame();
      return;
    }
    this.prompt = prompt;
    this.recentPrompts = [...this.recentPrompts, prompt.text].slice(-RECENT_PROMPTS);
    this.round += 1;
    this.used = new Set();
    this.wall = [];
    this.skipped = new Set();
    this.misses = 0;
    this.goRound = null;
    this.phase = "intro";
    this.turnPlayerId = null;
    this.phaseEndsAt = Date.now() + introMs;
    this.phaseDurationMs = introMs;
    this.schedule(introMs, () => {
      this.phase = "turn";
      this.phaseEndsAt = null;
      this.phaseDurationMs = null;
      this.nextTurn();
    });
    this.changed();
  }

  private nextTurn() {
    this.clearTimer();
    this.clearBots();
    if (this.checkGameOver()) return;
    if (this.quotaMet()) {
      this.turnPlayerId = null;
      this.roundOver("quota");
      return;
    }
    if (this.skipChainComplete()) {
      this.promptSkipped();
      return;
    }
    // Once a prompt has been missed, everyone else gets one more turn at it, but the player who missed
    // never sees it again: when nobody is left to go, it moves on.
    if (this.goRound) {
      const eligible = new Set(this.eligible().map((p) => p.id));
      for (const id of this.goRound) if (!eligible.has(id)) this.goRound.delete(id);
      if (this.goRound.size === 0) {
        this.goRoundDone();
        return;
      }
    }
    // While a prompt is being skipped round the table, only players who haven't skipped yet get it.
    const next = this.findNextPlayer(this.wall.length === 0 && this.skipped.size > 0 ? this.skipped : undefined);
    if (!next) {
      // Everyone still alive is disconnected: wait for someone to come back.
      this.turnPlayerId = null;
      this.changed();
      return;
    }
    // Every turn gets the host's chosen time, however long the game runs.
    this.turnDurationMs = Math.round(this.settings.turnSeconds * 1000);
    this.turnEndsAt = Date.now() + this.turnDurationMs;
    this.turnPlayerId = next.id;
    this.lastTurnPlayerId = next.id;
    this.goRound?.delete(next.id);
    this.turnSeq += 1;
    this.schedule(this.turnDurationMs + LATENCY_GRACE_MS, () => this.onTimeout());
    this.planBot(next);
    this.changed();
  }

  /** Players who can still act on this prompt. */
  private eligible() {
    return this.players.filter((p) => !p.eliminated && p.connected);
  }

  private quota() {
    return promptQuota(this.prompt?.key.answers.size ?? 0, this.eligible().length);
  }

  /**
   * The prompt is done if ~60% of its answers are on the wall, or every active player has hit
   * their (pool-scaled) personal quota.
   */
  private quotaMet() {
    const who = this.eligible();
    if (!who.length || !this.prompt) return false;
    const { perPlayer, poolTarget } = this.quota();
    if (this.wall.length >= poolTarget) return true;
    if (this.wall.length < perPlayer) return false;
    const counts = new Map<string, number>();
    for (const w of this.wall) counts.set(w.playerId, (counts.get(w.playerId) ?? 0) + 1);
    return who.every((p) => (counts.get(p.id) ?? 0) >= perPlayer);
  }

  /** Nobody has answered and every active player has skipped. */
  private skipChainComplete() {
    if (this.wall.length > 0) return false;
    const who = this.eligible();
    return who.length > 0 && who.every((p) => this.skipped.has(p.id));
  }

  private promptSkipped() {
    this.turnPlayerId = null;
    this.deps.io.emit({ type: "promptSkipped" });
    this.schedule(SKIP_BEAT_MS, () => this.startRound(ROTATE_INTRO_MS));
    this.changed();
  }

  /** The go round after a miss is over: retire the prompt and show what could have been said. */
  private goRoundDone() {
    this.turnPlayerId = null;
    this.deps.io.emit({ type: "movedOn", couldHaveSaid: this.sampleMissed(3).map((m) => m.name) });
    this.schedule(SKIP_BEAT_MS, () => this.startRound(ROTATE_INTRO_MS));
    this.changed();
  }

  /** Queue a bot's typing and answers for the turn that just started. */
  private planBot(p: Player) {
    if (!p.bot || !this.prompt) return;
    const seq = this.turnSeq;
    if (p.bot === "picky" && this.wall.length === 0 && !this.skipped.has(p.id)) {
      this.botTimers.push(
        setTimeout(() => {
          if (this.turnSeq === seq && this.turnPlayerId === p.id) this.pass(p.id);
        }, PICKY_DELAY_MS),
      );
      return;
    }
    const steps = planTurn(p.bot, {
      ds: this.deps.ds,
      prompt: this.prompt,
      used: this.used,
      turnMs: this.turnDurationMs,
      rng: this.deps.rng ?? Math.random,
    });
    for (const step of steps) {
      this.botTimers.push(
        setTimeout(() => {
          if (this.turnSeq !== seq || this.turnPlayerId !== p.id) return;
          if (step.submit) this.submit(p.id, step.text);
          else this.typing(p.id, step.text);
        }, step.at),
      );
    }
  }

  private clearBots() {
    for (const t of this.botTimers) clearTimeout(t);
    this.botTimers = [];
  }

  private onTimeout() {
    const p = this.turnPlayerId ? this.player(this.turnPlayerId) : undefined;
    if (!p || this.phase !== "turn") return;
    p.lives = Math.max(0, p.lives - 1);
    this.misses += 1;
    // The first miss keeps the prompt going for another go round; the second retires it.
    const retired = this.misses >= MISSES_PER_PROMPT;
    // A retired prompt's answers are safe to reveal; one still in play must stay secret.
    const couldHaveSaid = retired ? this.sampleMissed(3).map((m) => m.name) : [];
    this.deps.io.emit({ type: "timeout", playerId: p.id, livesLeft: p.lives, retired, couldHaveSaid });
    if (p.lives === 0) this.eliminate(p);
    // A full blessing bar that was waiting for room (already at the life cap) pays out now.
    else this.bless(p);
    this.turnPlayerId = null;
    if (this.checkGameOver()) return;
    // The first miss opens one go round for everyone but the player who missed.
    if (!retired && !this.goRound) {
      this.goRound = new Set(this.eligible().filter((q) => q.id !== p.id).map((q) => q.id));
    }
    // After the heart-break beat the game moves on: a fresh prompt if this was the last miss, otherwise
    // the next player carries on with the same one.
    this.schedule(TIMEOUT_BEAT_MS, () => (retired ? this.startRound(ROTATE_INTRO_MS) : this.nextTurn()));
    this.changed();
  }

  private roundOver(reason: "quota" | "exhausted") {
    this.phase = "roundOver";
    this.phaseEndsAt = Date.now() + ROUND_OVER_MS;
    this.phaseDurationMs = ROUND_OVER_MS;
    this.deps.io.emit({ type: "cleared", reason });
    this.schedule(ROUND_OVER_MS, () => {
      this.phaseEndsAt = null;
      this.startRound(ROTATE_INTRO_MS);
    });
    this.changed();
  }

  /**
   * Jirachi's blessing: a full bar grants one extra life (up to MAX_BONUS_LIVES above the starting
   * count) and the surplus carries over. At the life cap the bar just stays full, and pays out as soon
   * as the player loses a life.
   */
  private bless(p: Player) {
    if (p.eliminated) return;
    const cap = this.settings.lives + MAX_BONUS_LIVES;
    while (p.blessing >= BLESSING_THRESHOLD && p.lives < cap) {
      p.blessing -= BLESSING_THRESHOLD;
      p.lives += 1;
      this.deps.io.emit({ type: "blessed", playerId: p.id, livesNow: p.lives });
    }
    if (p.lives >= cap) p.blessing = Math.min(p.blessing, BLESSING_THRESHOLD);
  }

  private eliminate(p: Player) {
    if (p.eliminated) return;
    p.eliminated = true;
    p.eliminatedOrder = ++this.eliminations;
    this.deps.io.emit({ type: "eliminated", playerId: p.id });
  }

  private checkGameOver(): boolean {
    if (this.phase === "lobby" || this.phase === "gameOver") return false;
    const alive = this.players.filter((p) => !p.eliminated);
    if (alive.length > 1) return false;
    this.endGame();
    return true;
  }

  private endGame() {
    this.clearTimer();
    this.clearBots();
    this.phase = "gameOver";
    this.turnPlayerId = null;
    this.phaseEndsAt = null;
    this.phaseDurationMs = null;

    const ranked = [...this.players].sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if ((a.eliminatedOrder ?? 0) !== (b.eliminatedOrder ?? 0)) return (b.eliminatedOrder ?? 0) - (a.eliminatedOrder ?? 0);
      return b.points - a.points;
    });
    const alive = this.players.filter((p) => !p.eliminated);
    const best = this.gameAnswers.reduce<WallEntry | null>((top, e) => (!top || e.points > top.points ? e : top), null);
    const nick = (id: string) => this.player(id)?.nickname ?? "?";

    this.results = {
      winnerId: alive.length === 1 ? alive[0].id : null,
      standings: ranked.map((p, i) => ({
        playerId: p.id,
        nickname: p.nickname,
        place: i + 1,
        points: p.points,
        answers: p.answers,
        best: p.best,
      })),
      bestAnswer: best ? { ...best, nickname: nick(best.playerId) } : null,
      missed: this.sampleMissed(6),
    };
    this.deps.usage?.flush();
    this.changed();
  }

  private sampleMissed(n: number) {
    if (!this.prompt) return [];
    const rng = this.deps.rng ?? Math.random;
    // Draw from the better-known leftovers: "you could've said Hoenn" lands better than trivia.
    const left = [...this.prompt.key.answers]
      .filter((id) => !this.used.has(id))
      .map((id) => this.deps.ds.get(id)!)
      .sort((a, b) => b.fame - a.fame)
      .slice(0, n * 3);
    const picked: Entity[] = [];
    while (left.length && picked.length < n) picked.push(left.splice(Math.floor(rng() * left.length), 1)[0]);
    return picked.sort((a, b) => b.fame - a.fame).map((e) => ({ name: e.name, sprite: e.sprite }));
  }

  // --- Helpers --------------------------------------------------------------

  getPlayer(id: string) {
    return this.players.find((p) => p.id === id);
  }

  /** Seated player (not left) or watching spectator. */
  getMember(id: string) {
    return this.players.find((p) => p.id === id && !p.left) ?? this.spectators.find((s) => s.id === id);
  }

  private player(id: string) {
    return this.getPlayer(id);
  }

  /** Late joiners become trainers once there is a free seat in the lobby. */
  private promoteSpectators() {
    if (this.phase !== "lobby") return;
    for (const spec of [...this.spectators]) {
      if (this.players.length >= MAX_PLAYERS) break;
      const idx = this.spectators.indexOf(spec);
      if (idx < 0) continue;
      if (spec.graceTimer) clearTimeout(spec.graceTimer);
      this.spectators.splice(idx, 1);
      if (!spec.connected) continue;
      this.players.push({
        id: spec.id,
        token: spec.token,
        nickname: spec.nickname,
        bot: null,
        mascot: this.nextMascot(),
        ready: false,
        connected: true,
        lives: this.settings.lives,
        points: 0,
        blessing: 0,
        answers: 0,
        eliminated: false,
        disconnectedAt: null,
        graceTimer: null,
        eliminatedOrder: null,
        best: null,
        lastSubmitAt: 0,
        left: false,
      });
    }
  }

  private nextMascot(preferred?: string): MascotId {
    return claimMascot(
      this.players.filter((p) => !p.left).map((p) => p.mascot),
      preferred,
    );
  }

  /** Next alive, connected player after the previous turn holder, in seat order. */
  private findNextPlayer(exclude?: Set<string>): Player | null {
    // Bots alone don't make a game: wait for a human to come back rather than play to an empty room.
    if (this.humansConnected() === 0) return null;
    const n = this.players.length;
    const start = this.players.findIndex((p) => p.id === this.lastTurnPlayerId);
    for (let i = 1; i <= n; i++) {
      const p = this.players[(start + i + n) % n];
      if (!p.eliminated && p.connected && !exclude?.has(p.id)) return p;
    }
    return null;
  }

  private markConnected(p: Player | Spectator) {
    if (p.graceTimer) clearTimeout(p.graceTimer);
    p.graceTimer = null;
    p.connected = true;
    p.disconnectedAt = null;
    if ("bot" in p) {
      if (!p.bot && !this.player(this.hostId)?.connected) this.hostId = p.id;
      if (this.phase === "turn" && !this.turnPlayerId && !this.timer) {
        this.nextTurn();
        return;
      }
    }
    this.changed();
  }

  private reassignHost() {
    const next = this.players.find((p) => p.connected && !p.bot && p.id !== this.hostId);
    if (next) {
      this.hostId = next.id;
      if (this.phase === "lobby") next.ready = true;
    }
  }

  private schedule(ms: number, fn: () => void) {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      fn();
    }, ms);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  dispose() {
    this.clearTimer();
    this.clearBots();
    for (const p of this.players) if (p.graceTimer) clearTimeout(p.graceTimer);
    for (const s of this.spectators) if (s.graceTimer) clearTimeout(s.graceTimer);
  }

  private changed() {
    this.lastActivity = Date.now();
    this.deps.io.broadcastState(this);
  }

  snapshot(): RoomState {
    const now = Date.now();
    return {
      code: this.code,
      phase: this.phase,
      hostId: this.hostId,
      settings: this.settings,
      players: this.players.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        bot: p.bot,
        mascot: p.mascot,
        ready: p.ready,
        connected: p.connected,
        lives: p.lives,
        points: p.points,
        blessing: p.blessing,
        answers: p.answers,
        eliminated: p.eliminated,
      })),
      spectators: this.spectators.map((s) => ({
        id: s.id,
        nickname: s.nickname,
        connected: s.connected,
      })),
      round: this.round,
      prompt: this.prompt
        ? {
            text: this.prompt.text,
            scope: this.prompt.scope,
            category: this.prompt.category,
            domain: this.prompt.domain,
            total: this.prompt.key.answers.size,
          }
        : null,
      wall: this.wall,
      skipped: [...this.skipped],
      misses: this.misses,
      turn: this.turnPlayerId
        ? { playerId: this.turnPlayerId, endsInMs: Math.max(0, this.turnEndsAt - now), durationMs: this.turnDurationMs }
        : null,
      phaseEndsInMs: this.phaseEndsAt ? Math.max(0, this.phaseEndsAt - now) : null,
      phaseDurationMs: this.phaseEndsAt ? this.phaseDurationMs : null,
      results: this.results,
      rematchAsks: [...this.rematchAsks],
    };
  }
}
