/**
 * Wire protocol between the Next.js client and the Socket.IO game server.
 * Everything here is safe to send to clients: no answer keys, only claimed answers.
 */
import { DIFFICULTY_CATEGORIES, type CategoryId, type DifficultyId, type GenRange } from "./categories";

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
export const REJOIN_GRACE_MS = 60_000;
/** A prompt is cleared (and a new one starts) once every active player has this many correct answers on it. */
export const ANSWERS_PER_PLAYER = 4;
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
  connected: boolean;
  lives: number;
  points: number;
  /** Progress toward Jirachi's next blessing, 0..BLESSING_THRESHOLD. */
  blessing: number;
  answers: number;
  eliminated: boolean;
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
  /** The prompt is done: everyone reached ANSWERS_PER_PLAYER, or the answer pool ran dry. */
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
  createRoom: (p: { nickname: string }, ack: Ack<JoinResult>) => void;
  joinRoom: (p: { code: string; nickname: string; token?: string }, ack: Ack<JoinResult>) => void;
  leaveRoom: () => void;
  updateSettings: (p: Partial<Settings>) => void;
  addBot: (p: { kind: BotKind }, ack?: Ack<object>) => void;
  removeBot: (p: { playerId: string }) => void;
  startGame: (ack: Ack<object>) => void;
  submitAnswer: (p: { text: string }) => void;
  typing: (p: { text: string }) => void;
  skipPrompt: () => void;
  playAgain: () => void;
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
