/**
 * Wire protocol between the Next.js client and the Socket.IO game server.
 * Everything here is safe to send to clients: no answer keys, only claimed answers.
 */
import { DIFFICULTY_CATEGORIES, type CategoryId, type DifficultyId, type GenRange } from "./categories";
import type { MascotId } from "./mascots";

export type Phase = "lobby" | "intro" | "turn" | "roundOver" | "gameOver";
export type RarityTier = "common" | "uncommon" | "rare" | "ultra";
export type AnswerDomain = "pokemon" | "move" | "ability" | "item" | "character" | "team" | "place" | "region";

export type Settings = {
  /** Seconds per turn. It stays the same for the whole game. */
  turnSeconds: number;
  lives: number;
  /** Easy / Party / Pokédex Complete. Caps how hard the prompts can get. */
  difficulty: DifficultyId;
  categories: CategoryId[];
  gens: GenRange;
};

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
/** Late joiners watch instead of bouncing. Same cap as seats, so a full room can still have a gallery. */
export const MAX_SPECTATORS = MAX_PLAYERS;
export const REJOIN_GRACE_MS = 60_000;
/** Cap on how many correct answers each player needs on a prompt (big pools). */
export const ANSWERS_PER_PLAYER = 4;
/** A prompt also clears once this share of its answer pool has been found, so tiny pools don't drag. */
export const POOL_CLEAR_RATIO = 0.6;

/**
 * How many answers it takes to finish a prompt. Big pools still cap at ANSWERS_PER_PLAYER each;
 * a 12-answer prompt in a 6-player lobby only needs one each, and anything that's 60% found is done.
 */
export function promptQuota(total: number, playerCount: number) {
  const n = Math.max(1, playerCount);
  const poolTarget = Math.max(1, Math.ceil(total * POOL_CLEAR_RATIO));
  const perPlayer = Math.max(1, Math.min(ANSWERS_PER_PLAYER, Math.floor(poolTarget / n)));
  return { perPlayer, poolTarget };
}

/** Small pools are shown exactly (a warning); big ones are rounded so they feel like permission to guess. */
export function formatPoolSize(total: number) {
  if (total <= 20) return `${total} answers`;
  return `~${Math.round(total / 10) * 10} answers`;
}
/**
 * Running out of time costs a life. The first miss on a prompt keeps it in play for another go round
 * the table; once this many misses have piled up on one prompt, it is retired for a fresh one.
 */
export const MISSES_PER_PROMPT = 2;
/**
 * Jirachi's blessing: every correct answer fills the player's blessing bar by the points it scored (so
 * rarer answers fill it faster). A full bar summons Jirachi, who grants one extra life. Answers are worth
 * 100-300 points, so this takes dozens of answers: a reward for a long run of good (ideally rare) answers.
 */
export const BLESSING_THRESHOLD = 5000;
/** Blessings can lift a player this many lives above the starting count. */
export const MAX_BONUS_LIVES = 2;

export const SETTING_LIMITS = {
  turnSeconds: { min: 5, max: 30 },
  lives: { min: 1, max: 5 },
} as const;

/**
 * Server-run test players. Each kind exercises a different path through the game.
 *  - whiz:   fast and always right (keeps rounds moving, drains the answer pool)
 *  - casual: mostly right, sometimes typos, wrong guesses, or gives up
 *  - clumsy: every turn tries a wrong answer, a duplicate, then a typo'd correct one
 *  - sleepy: never answers (tests timeouts, heart loss, and elimination)
 *  - picky:  skips every fresh prompt it is dealt, then plays like casual once a prompt is in play
 */
export const BOT_KINDS = {
  whiz: { label: "Whiz", emoji: "⚡", blurb: "Fast and always right" },
  casual: { label: "Casual", emoji: "🙂", blurb: "Mostly right, sometimes slips" },
  clumsy: { label: "Clumsy", emoji: "🤪", blurb: "Wrong, duplicate, typo, then right" },
  sleepy: { label: "Sleepy", emoji: "😴", blurb: "Never answers (times out)" },
  picky: { label: "Picky", emoji: "⏭️", blurb: "Skips fresh prompts (tests skipping)" },
} as const;
export type BotKind = keyof typeof BOT_KINDS;
export const BOT_KIND_IDS = Object.keys(BOT_KINDS) as BotKind[];
export const isBotKind = (v: unknown): v is BotKind => typeof v === "string" && v in BOT_KINDS;

export type PublicPlayer = {
  id: string;
  nickname: string;
  /** Present for bots, so the UI can badge them. */
  bot: BotKind | null;
  /** Party Pokémon this player stands as in the arena. Unique per room while seats last. */
  mascot: MascotId;
  /** Lobby ready-up. Bots and the host start ready; guests toggle this. */
  ready: boolean;
  connected: boolean;
  lives: number;
  points: number;
  /** Progress toward Jirachi's next blessing, 0..BLESSING_THRESHOLD. */
  blessing: number;
  answers: number;
  eliminated: boolean;
};

/** Someone who joined after the match started. They sit automatically on Play again. */
export type PublicSpectator = {
  id: string;
  nickname: string;
  connected: boolean;
};

export type WallEntry = {
  seq: number;
  playerId: string;
  name: string;
  sprite: string | null;
  domain: AnswerDomain;
  points: number;
  tier: RarityTier;
};

export type PublicPrompt = {
  text: string;
  /** e.g. "Gen 1–4 only" when a generation filter applies. */
  scope: string | null;
  category: CategoryId;
  domain: AnswerDomain;
  /** Size of the answer pool. The answers themselves never leave the server. */
  total: number;
};

export type Standing = {
  playerId: string;
  nickname: string;
  place: number;
  points: number;
  answers: number;
  best: WallEntry | null;
};

export type GameResults = {
  winnerId: string | null;
  standings: Standing[];
  bestAnswer: (WallEntry & { nickname: string }) | null;
  /** A few answers nobody found on the final prompt (safe to reveal: the game is over). */
  missed: { name: string; sprite: string | null }[];
};

export type RoomState = {
  code: string;
  phase: Phase;
  hostId: string;
  settings: Settings;
  players: PublicPlayer[];
  /** Late joiners watching this match. Promoted into `players` when the lobby opens. */
  spectators: PublicSpectator[];
  round: number;
  prompt: PublicPrompt | null;
  wall: WallEntry[];
  /** Players who have skipped the current prompt. Skipping is only possible until someone answers it. */
  skipped: string[];
  /** Players who have run out of time on the current prompt (it is retired at MISSES_PER_PROMPT). */
  misses: number;
  turn: { playerId: string; endsInMs: number; durationMs: number } | null;
  /** Countdown for intro / round-over interstitials. */
  phaseEndsInMs: number | null;
  phaseDurationMs: number | null;
  results: GameResults | null;
  /** Player/spectator ids who asked the host to Play again. Cleared when the lobby opens. */
  rematchAsks: string[];
};

export type AttemptStatus = "duplicate" | "wrong" | "unknown";

export type GameEvent =
  | { type: "accepted"; entry: WallEntry }
  | { type: "attempt"; playerId: string; input: string; status: AttemptStatus; name: string | null }
  /**
   * A player ran out of time and lost a life. If that was the prompt's last miss (`retired`), it is replaced
   * and a few of its unclaimed answers are revealed; otherwise the prompt stays in play.
   */
  | { type: "timeout"; playerId: string; livesLeft: number; retired: boolean; couldHaveSaid: string[] }
  | { type: "eliminated"; playerId: string }
  /** The blessing bar filled: Jirachi grants this player an extra life. */
  | { type: "blessed"; playerId: string; livesNow: number }
  | { type: "skipped"; playerId: string }
  /** The prompt is done: everyone hit their quota, ~60% of the pool was found, or the bank ran dry. */
  | { type: "cleared"; reason: "quota" | "exhausted" }
  /** A player skipped the fresh prompt; the turn passes on. */
  | { type: "passed"; playerId: string }
  /** Every player skipped it, so a new prompt is coming. */
  | { type: "promptSkipped" }
  /** After a miss everyone else had their turn on the prompt, so it is retired (answers are safe to reveal). */
  | { type: "movedOn"; couldHaveSaid: string[] }
  | { type: "typing"; playerId: string; text: string };

export type Ack<T> = (res: ({ ok: true } & T) | { ok: false; error: string }) => void;

export type JoinResult = { code: string; playerId: string; token: string };

export interface ClientToServerEvents {
  createRoom: (p: { nickname: string; mascot?: string }, ack: Ack<JoinResult>) => void;
  joinRoom: (p: { code: string; nickname: string; token?: string; mascot?: string }, ack: Ack<JoinResult>) => void;
  leaveRoom: () => void;
  updateSettings: (p: Partial<Settings>) => void;
  addBot: (p: { kind: BotKind }, ack?: Ack<object>) => void;
  /** Lobby only: claim a free mascot so the arena seat is “your guy”. */
  setMascot: (p: { mascot: string }, ack?: Ack<object>) => void;
  /** Lobby only: guests (and the host) mark themselves ready so Start can light up. */
  setReady: (p: { ready: boolean }, ack?: Ack<object>) => void;
  removeBot: (p: { playerId: string }) => void;
  startGame: (ack: Ack<object>) => void;
  submitAnswer: (p: { text: string }) => void;
  typing: (p: { text: string }) => void;
  skipPrompt: () => void;
  playAgain: () => void;
  /** Results only: guests nudge the host instead of staring at standings. */
  askRematch: (ack?: Ack<object>) => void;
}

export interface ServerToClientEvents {
  roomState: (s: RoomState) => void;
  gameEvent: (e: GameEvent) => void;
}

export const DEFAULT_SETTINGS: Settings = {
  turnSeconds: 10,
  lives: 3,
  difficulty: "party",
  categories: [...DIFFICULTY_CATEGORIES.party],
  gens: { min: 1, max: 9 },
};

export function normalizeRoomCode(code: string) {
  return code.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
}

export function sanitizeNickname(name: string) {
  return name.replace(/\s+/g, " ").trim().slice(0, 16);
}
