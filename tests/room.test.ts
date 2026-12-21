import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDataset } from "../src/engine/dataset";
import type { Prompt } from "../src/engine/prompts/generate";
import { mulberry32 } from "../src/engine/random";
import type { GameEvent, RoomState } from "../src/shared/protocol";
import { HOST_PRESETS, matchingHostPreset } from "../src/shared/categories";
import { MASCOTS } from "../src/shared/mascots";
import { ANSWERS_PER_PLAYER, BLESSING_THRESHOLD, DEFAULT_SETTINGS, MAX_BONUS_LIVES, POOL_CLEAR_RATIO, promptQuota } from "../src/shared/protocol";
import { INTRO_MS, LATENCY_GRACE_MS, ROTATE_INTRO_MS, Room, RoomError, SKIP_BEAT_MS, TIMEOUT_BEAT_MS } from "../server/room";

const ds = getDataset();

function setup(seed = 1) {
  const events: { event: GameEvent; to?: string }[] = [];
  let state: RoomState | null = null;
  const room = new Room("TEST", {
    ds,
    rng: mulberry32(seed),
    io: {
      broadcastState: (r) => (state = r.snapshot()),
      emit: (event, to) => events.push({ event, to }),
    },
  });
  return {
    room,
    events,
    state: () => state!,
    prompt: () => (room as unknown as { prompt: Prompt }).prompt,
    eventsOf: <T extends GameEvent["type"]>(type: T) =>
      events.map((e) => e.event).filter((e): e is Extract<GameEvent, { type: T }> => e.type === type),
  };
}

/** Names of answers that are still unclaimed on the current prompt. */
function freeAnswers(t: ReturnType<typeof setup>) {
  const used = new Set(t.state().wall.map((w) => w.name));
  return [...t.prompt().key.answers].map((id) => ds.get(id)!.name).filter((n) => !used.has(n));
}

function startGame(t: ReturnType<typeof setup>, names = ["Ash", "Misty", "Brock"]) {
  const players = names.map((n) => t.room.join(n));
  t.room.start(players[0].id);
  vi.advanceTimersByTime(INTRO_MS);
  return players;
}

const turnLength = (t: ReturnType<typeof setup>) => t.state().turn!.durationMs + LATENCY_GRACE_MS;

/** Let the current turn time out and run through the beat and the next prompt's intro. */
function timeOut(t: ReturnType<typeof setup>) {
  vi.advanceTimersByTime(turnLength(t));
  vi.advanceTimersByTime(TIMEOUT_BEAT_MS);
  if (t.state().phase === "intro") vi.advanceTimersByTime(ROTATE_INTRO_MS);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("lobby", () => {
  it("makes the first player host and rejects duplicate nicknames", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    expect(t.room.hostId).toBe(ash.id);
    expect(() => t.room.join("ash")).toThrow(RoomError);
    t.room.join("Misty");
    expect(t.state().players.map((p) => p.nickname)).toEqual(["Ash", "Misty"]);
  });

  it("caps rooms at 8 players", () => {
    const t = setup();
    for (let i = 0; i < 8; i++) t.room.join(`P${i}`);
    expect(() => t.room.join("P8")).toThrow(/full/);
    expect(new Set(t.state().players.map((p) => p.mascot)).size).toBe(8);
  });

  it("only lets the host start, and only with 2+ players", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    expect(() => t.room.start(ash.id)).toThrow(/at least 2/);
    const misty = t.room.join("Misty");
    expect(() => t.room.start(misty.id)).toThrow(/host/);
    t.room.start(ash.id);
    expect(t.state().phase).toBe("intro");
  });

  it("lets guests ready-up; the host can start before everyone is ready", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    const misty = t.room.join("Misty");
    expect(t.state().players.find((p) => p.id === ash.id)?.ready).toBe(true);
    expect(t.state().players.find((p) => p.id === misty.id)?.ready).toBe(false);

    t.room.setReady(misty.id, true);
    expect(t.state().players.find((p) => p.id === misty.id)?.ready).toBe(true);
    t.room.setReady(misty.id, false);
    expect(t.state().players.find((p) => p.id === misty.id)?.ready).toBe(false);

    t.room.addBot(ash.id, "whiz");
    expect(t.state().players.find((p) => p.bot)?.ready).toBe(true);

    t.room.start(ash.id);
    expect(t.state().phase).toBe("intro");
    expect(() => t.room.setReady(misty.id, true)).toThrow(/lobby/);
  });

  it("clamps settings and ignores non-hosts", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    const misty = t.room.join("Misty");
    t.room.updateSettings(misty.id, { lives: 5 });
    expect(t.state().settings.lives).toBe(3);
    t.room.updateSettings(ash.id, { lives: 99, turnSeconds: 1, gens: { min: 4, max: 2 }, categories: [] });
    expect(t.state().settings).toMatchObject({ lives: 5, turnSeconds: 5, gens: { min: 2, max: 4 } });
    expect(t.state().settings.categories.length).toBeGreaterThan(0);
    expect(t.state().settings.difficulty).toBe("party");
    t.room.updateSettings(ash.id, { difficulty: "hard" });
    expect(t.state().settings.difficulty).toBe("hard");
    expect(t.state().settings.categories).toContain("stats");
    t.room.updateSettings(ash.id, { difficulty: "easy" });
    expect(t.state().settings.difficulty).toBe("easy");
    expect(t.state().settings.categories).not.toContain("stats");
    t.room.updateSettings(ash.id, { difficulty: "nope" as never });
    expect(t.state().settings.difficulty).toBe("easy");
  });

  it("applies host presets as a bundle of difficulty, gens, and categories", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    expect(matchingHostPreset(t.state().settings)).toBeNull();

    for (const p of HOST_PRESETS) {
      t.room.updateSettings(ash.id, { difficulty: p.difficulty, categories: [...p.categories], gens: { ...p.gens } });
      expect(matchingHostPreset(t.state().settings)).toBe(p.id);
    }

    const kids = HOST_PRESETS.find((p) => p.id === "kids")!;
    expect(kids.gens).toEqual({ min: 1, max: 3 });
    expect(kids.difficulty).toBe("easy");
    expect(kids.categories).not.toContain("stats");
    expect(kids.categories).not.toContain("pokedex");

    const kanto = HOST_PRESETS.find((p) => p.id === "kantoNight")!;
    expect(kanto.gens).toEqual({ min: 1, max: 1 });
    expect(kanto.difficulty).toBe("party");

    const lore = HOST_PRESETS.find((p) => p.id === "lore")!;
    expect(lore.categories).not.toContain("stats");
    expect(lore.categories).not.toContain("moves");
    expect(lore.categories).toContain("characters");
    expect(lore.categories).toContain("places");
  });

  it("gives every seat a unique mascot and lets players swap in the lobby", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    const misty = t.room.join("Misty", undefined, "charmander");
    expect(t.state().players.find((p) => p.id === ash.id)?.mascot).toBe(MASCOTS[0].id);
    expect(t.state().players.find((p) => p.id === misty.id)?.mascot).toBe("charmander");
    expect(new Set(t.state().players.map((p) => p.mascot)).size).toBe(2);

    t.room.setMascot(ash.id, "pikachu");
    expect(t.state().players.find((p) => p.id === ash.id)?.mascot).toBe("pikachu");
    expect(() => t.room.setMascot(misty.id, "pikachu")).toThrow(/already claimed/);
    expect(() => t.room.setMascot(ash.id, "missingno")).toThrow(/party Pokémon/);

    t.room.start(ash.id);
    expect(() => t.room.setMascot(ash.id, "eevee")).toThrow(/lobby/);
  });

  it("honors a preferred mascot on join unless someone already claimed it", () => {
    const t = setup();
    t.room.join("Ash", undefined, "gengar");
    const misty = t.room.join("Misty", undefined, "gengar");
    expect(t.state().players[0].mascot).toBe("gengar");
    expect(t.state().players.find((p) => p.id === misty.id)?.mascot).not.toBe("gengar");
    expect(t.state().players.find((p) => p.id === misty.id)?.mascot).toBe(MASCOTS[0].id);
  });
});

describe("turns", () => {
  it("gives everyone 10 seconds to read the first prompt before turns start", () => {
    const t = setup();
    const [ash] = ["Ash", "Misty"].map((n) => t.room.join(n));
    t.room.start(ash.id);
    expect(t.state().phase).toBe("intro");
    expect(t.state().phaseDurationMs).toBe(INTRO_MS);
    expect(INTRO_MS).toBe(10_000);
    expect(t.state().prompt?.text).toMatch(/^Name /);
    expect(t.state().turn).toBeNull();
    vi.advanceTimersByTime(INTRO_MS - 1);
    expect(t.state().phase).toBe("intro");
    expect(t.state().turn).toBeNull();
    vi.advanceTimersByTime(1);
    expect(t.state().phase).toBe("turn");
    expect(t.state().turn).not.toBeNull();
  });

  it("shows a prompt, then hands the turn to a player", () => {
    const t = setup();
    startGame(t);
    const s = t.state();
    expect(s.phase).toBe("turn");
    expect(s.prompt?.text).toMatch(/^Name /);
    expect(s.turn?.durationMs).toBe(10_000);
  });

  it("accepts a valid answer, adds it to the wall and passes the turn", () => {
    const t = setup();
    startGame(t);
    const first = t.state().turn!.playerId;
    t.room.submit(first, freeAnswers(t)[0]);
    expect(t.eventsOf("accepted")).toHaveLength(1);
    expect(t.state().wall).toHaveLength(1);
    expect(t.state().players.find((p) => p.id === first)!.points).toBeGreaterThanOrEqual(100);
    expect(t.state().turn!.playerId).not.toBe(first);
  });

  it("ignores answers from players whose turn it isn't", () => {
    const t = setup();
    const players = startGame(t);
    const other = players.find((p) => p.id !== t.state().turn!.playerId)!;
    t.room.submit(other.id, freeAnswers(t)[0]);
    expect(t.eventsOf("accepted")).toHaveLength(0);
  });

  it("lets a player keep trying after a duplicate or wrong answer", () => {
    const t = setup();
    startGame(t);
    const first = t.state().turn!.playerId;
    const answer = freeAnswers(t)[0];
    t.room.submit(first, answer);
    const second = t.state().turn!.playerId;
    vi.advanceTimersByTime(200);
    t.room.submit(second, answer);
    expect(t.eventsOf("attempt").at(-1)).toMatchObject({ status: "duplicate", playerId: second });
    vi.advanceTimersByTime(200);
    t.room.submit(second, "zzzzzz");
    expect(t.eventsOf("attempt").at(-1)).toMatchObject({ status: "unknown" });
    expect(t.state().turn!.playerId).toBe(second);
    vi.advanceTimersByTime(200);
    t.room.submit(second, freeAnswers(t)[0]);
    expect(t.state().turn!.playerId).not.toBe(second);
  });

  it("takes a life on a miss but keeps the prompt for another go round", () => {
    const t = setup();
    const players = startGame(t);
    const first = t.state().turn!.playerId;
    const prompt = t.state().prompt!.text;
    t.room.submit(first, freeAnswers(t)[0]);
    const second = t.state().turn!.playerId;
    vi.advanceTimersByTime(turnLength(t));

    const [timeout] = t.eventsOf("timeout");
    expect(timeout).toMatchObject({ playerId: second, livesLeft: 2, retired: false });
    // The prompt is still live, so nothing about its answers is given away.
    expect(timeout.couldHaveSaid).toEqual([]);
    expect(t.state().turn).toBeNull();
    expect(t.state().misses).toBe(1);

    // After the heart-break beat the next player carries on with the same prompt, no new intro.
    vi.advanceTimersByTime(TIMEOUT_BEAT_MS);
    const s = t.state();
    expect(s.phase).toBe("turn");
    expect(s.round).toBe(1);
    expect(s.prompt!.text).toBe(prompt);
    expect(s.wall).toHaveLength(1);
    const order = players.map((p) => p.id);
    expect(s.turn!.playerId).toBe(order[(order.indexOf(second) + 1) % order.length]);
  });

  it("gives everyone else a go after a miss, then moves on without the one who missed", () => {
    const t = setup();
    const players = startGame(t);
    const prompt = t.state().prompt!.text;
    const missed = t.state().turn!.playerId;
    timeOut(t); // first miss: the others carry on with the same prompt
    const turnsTaken: string[] = [];
    for (let i = 0; i < players.length - 1; i++) {
      expect(t.state().prompt!.text).toBe(prompt);
      turnsTaken.push(t.state().turn!.playerId);
      t.room.submit(t.state().turn!.playerId, freeAnswers(t)[0]);
      vi.advanceTimersByTime(200);
    }
    // Everyone but the player who missed had one turn; the prompt never came back to them.
    expect(turnsTaken).not.toContain(missed);
    expect(new Set(turnsTaken).size).toBe(players.length - 1);
    const moved = t.eventsOf("movedOn");
    expect(moved).toHaveLength(1);
    expect(moved[0].couldHaveSaid.length).toBeGreaterThan(0);
    expect(t.state().turn).toBeNull();

    vi.advanceTimersByTime(SKIP_BEAT_MS);
    const s = t.state();
    expect(s.phase).toBe("intro");
    expect(s.round).toBe(2);
    expect(s.prompt!.text).not.toBe(prompt);
    expect(s.misses).toBe(0);
  });

  it("in a two-player game, passes the question to the other player once and then moves on", () => {
    const t = setup();
    const [a, b] = startGame(t, ["A", "B"]);
    const prompt = t.state().prompt!.text;
    const missed = t.state().turn!.playerId;
    const other = missed === a.id ? b.id : a.id;
    timeOut(t);
    expect(t.state().turn!.playerId).toBe(other);
    expect(t.state().prompt!.text).toBe(prompt);
    t.room.submit(other, freeAnswers(t)[0]);
    vi.advanceTimersByTime(200);
    // The turn does not come back to the player who missed.
    expect(t.state().turn).toBeNull();
    vi.advanceTimersByTime(SKIP_BEAT_MS);
    expect(t.state().round).toBe(2);
    expect(t.state().prompt!.text).not.toBe(prompt);
  });

  it("retires the prompt straight away when a second player misses during the go round", () => {
    const t = setup();
    const players = startGame(t);
    const prompt = t.state().prompt!.text;
    timeOut(t); // first miss
    const second = t.state().turn!.playerId;
    vi.advanceTimersByTime(turnLength(t));
    const timeout = t.eventsOf("timeout").at(-1)!;
    expect(timeout).toMatchObject({ playerId: second, retired: true });
    expect(timeout.couldHaveSaid.length).toBeGreaterThan(0);
    expect(timeout.couldHaveSaid.every((n) => freeAnswers(t).includes(n))).toBe(true);

    vi.advanceTimersByTime(TIMEOUT_BEAT_MS);
    const s = t.state();
    expect(s.phase).toBe("intro");
    expect(s.round).toBe(2);
    expect(s.prompt!.text).not.toBe(prompt);
    expect(s.wall).toHaveLength(0);
    expect(s.misses).toBe(0);
    expect(s.phaseDurationMs).toBe(ROTATE_INTRO_MS);

    // The player after the one who missed last opens the new prompt.
    vi.advanceTimersByTime(ROTATE_INTRO_MS);
    const order = players.map((p) => p.id);
    expect(t.state().turn!.playerId).toBe(order[(order.indexOf(second) + 1) % order.length]);
  });
  it("keeps the same prompt while answers keep coming", () => {
    const t = setup();
    startGame(t);
    const prompt = t.state().prompt!.text;
    for (let i = 0; i < 4; i++) {
      t.room.submit(t.state().turn!.playerId, freeAnswers(t)[0]);
      vi.advanceTimersByTime(200);
    }
    expect(t.state().prompt!.text).toBe(prompt);
    expect(t.state().round).toBe(1);
    expect(t.state().wall).toHaveLength(4);
  });

  it("keeps every turn the same length, however long the game runs", () => {
    const t = setup();
    startGame(t, ["A", "B"]);
    const durations: number[] = [];
    for (let i = 0; i < 30; i++) {
      durations.push(t.state().turn!.durationMs);
      t.room.submit(t.state().turn!.playerId, freeAnswers(t)[0]);
      vi.advanceTimersByTime(200);
      if (t.state().phase !== "turn") break;
    }
    expect(durations.length).toBeGreaterThan(5);
    expect(new Set(durations)).toEqual(new Set([10_000]));
  });

  it("ends the game when one player is left standing", () => {
    const t = setup();
    const [ash] = startGame(t, ["Ash", "Misty"]);
    t.room.updateSettings(ash.id, { lives: 1 }); // ignored mid-game
    for (let i = 0; i < 10 && t.state().phase !== "gameOver"; i++) timeOut(t);
    const s = t.state();
    expect(s.phase).toBe("gameOver");
    expect(t.eventsOf("eliminated")).toHaveLength(1);
    const loser = t.eventsOf("eliminated")[0].playerId;
    expect(s.results!.winnerId).not.toBe(loser);
    expect(s.results!.standings[0].playerId).toBe(s.results!.winnerId);
    expect(s.results!.missed.length).toBeGreaterThan(0);
  });

  it("starts a new prompt when the answers run out", () => {
    const t = setup();
    startGame(t, ["A", "B"]);
    const firstPrompt = t.state().prompt!.text;
    // Claim everything but one answer directly, then answer the last one through the game.
    const used = (t.room as unknown as { used: Set<string> }).used;
    const ids = [...t.prompt().key.answers];
    for (const id of ids.slice(0, -1)) used.add(id);
    t.room.submit(t.state().turn!.playerId, ds.get(ids.at(-1)!)!.name);
    expect(t.eventsOf("cleared")).toEqual([{ type: "cleared", reason: "exhausted" }]);
    expect(t.state().phase).toBe("roundOver");
    vi.advanceTimersByTime(3500);
    expect(t.state().phase).toBe("intro");
    expect(t.state().round).toBe(2);
    expect(t.state().prompt!.text).not.toBe(firstPrompt);
    expect(t.state().wall).toHaveLength(0);
  });
});

/** Answer correctly for whoever's turn it is, `n` times (stopping early if the prompt changes state). */
function answerTurns(t: ReturnType<typeof setup>, n: number) {
  for (let i = 0; i < n && t.state().phase === "turn" && t.state().turn; i++) {
    t.room.submit(t.state().turn!.playerId, freeAnswers(t)[0]);
    vi.advanceTimersByTime(200);
  }
}

describe("clearing a prompt", () => {
  it("scales how many answers you need with the pool size and the lobby", () => {
    expect(promptQuota(12, 6)).toEqual({ perPlayer: 1, poolTarget: 8 });
    expect(promptQuota(12, 2)).toEqual({ perPlayer: 4, poolTarget: 8 });
    expect(promptQuota(80, 2)).toEqual({ perPlayer: 4, poolTarget: 48 });
    expect(POOL_CLEAR_RATIO).toBe(0.6);
    expect(ANSWERS_PER_PLAYER).toBe(4);
  });

  it("moves on once every player hits the (scaled) quota", () => {
    const t = setup();
    startGame(t, ["A", "B"]);
    const first = t.state().prompt!.text;
    const q = promptQuota(t.state().prompt!.total, 2);
    const needed = Math.min(q.perPlayer * 2, q.poolTarget);
    expect(t.prompt().key.answers.size).toBeGreaterThanOrEqual(needed);
    answerTurns(t, needed - 1);
    expect(t.state().phase).toBe("turn");
    expect(t.state().prompt!.text).toBe(first);
    expect(t.eventsOf("cleared")).toHaveLength(0);
    answerTurns(t, 1);
    expect(t.eventsOf("cleared")).toEqual([{ type: "cleared", reason: "quota" }]);
    expect(t.state().phase).toBe("roundOver");
    vi.advanceTimersByTime(3500);
    expect(t.state().phase).toBe("intro");
    expect(t.state().round).toBe(2);
    expect(t.state().prompt!.text).not.toBe(first);
  });

  it("clears once about 60% of the pool is found, even if someone is behind", () => {
    const t = setup();
    startGame(t, ["A", "B", "C", "D"]);
    const q = promptQuota(t.state().prompt!.total, 4);
    // Four players rotating: after poolTarget answers, someone may still be short of perPlayer.
    answerTurns(t, q.poolTarget);
    expect(t.eventsOf("cleared")).toEqual([{ type: "cleared", reason: "quota" }]);
  });

  it("needs every player to hit the quota when the pool is large", () => {
    const t = setup();
    startGame(t, ["A", "B", "C"]);
    const q = promptQuota(t.state().prompt!.total, 3);
    if (q.poolTarget <= q.perPlayer * 3) return; // 60% would fire first on a small pool
    answerTurns(t, q.perPlayer * 3 - 1);
    expect(t.state().phase).toBe("turn");
    const counts = new Map<string, number>();
    for (const w of t.state().wall) counts.set(w.playerId, (counts.get(w.playerId) ?? 0) + 1);
    expect([...counts.values()].some((c) => c < q.perPlayer)).toBe(true);
  });

  it("ignores players who left or are eliminated when counting", () => {
    const t = setup();
    const [a, b, c] = startGame(t, ["A", "B", "C"]);
    // C drops out; A and B only have to hit the quota between themselves.
    t.room.disconnect(c.id);
    for (let i = 0; i < 40 && t.state().phase === "turn" && t.state().turn; i++) {
      const who = t.state().turn!.playerId;
      expect([a.id, b.id]).toContain(who);
      answerTurns(t, 1);
    }
    expect(t.eventsOf("cleared")).toHaveLength(1);
  });
});

describe("skipping a prompt", () => {
  it("passes the turn on without costing a life or shrinking the clock", () => {
    const t = setup();
    startGame(t, ["A", "B", "C"]);
    const first = t.state().turn!.playerId;
    const prompt = t.state().prompt!.text;
    t.room.pass(first);
    expect(t.eventsOf("passed")).toEqual([{ type: "passed", playerId: first }]);
    const second = t.state().turn!.playerId;
    expect(second).not.toBe(first);
    expect(t.state().prompt!.text).toBe(prompt);
    expect(t.state().skipped).toEqual([first]);
    expect(t.state().turn!.durationMs).toBe(10_000);
    expect(t.state().players.find((p) => p.id === first)!.lives).toBe(3);
    // The next player can skip it too.
    t.room.pass(second);
    expect(t.state().skipped).toEqual([first, second]);
    expect(t.state().turn!.playerId).not.toBe(first);
    expect(t.state().turn!.playerId).not.toBe(second);
    expect(t.state().turn!.durationMs).toBe(10_000);
  });

  it("swaps the prompt once every player has skipped it", () => {
    const t = setup();
    const players = startGame(t, ["A", "B", "C"]);
    const prompt = t.state().prompt!.text;
    for (let i = 0; i < 3; i++) t.room.pass(t.state().turn!.playerId);
    expect(t.eventsOf("passed")).toHaveLength(3);
    expect(t.eventsOf("promptSkipped")).toHaveLength(1);
    expect(t.state().turn).toBeNull();
    vi.advanceTimersByTime(SKIP_BEAT_MS);
    expect(t.state().phase).toBe("intro");
    expect(t.state().round).toBe(2);
    expect(t.state().prompt!.text).not.toBe(prompt);
    expect(t.state().skipped).toEqual([]);
    vi.advanceTimersByTime(ROTATE_INTRO_MS);
    expect(t.state().phase).toBe("turn");
    // Nobody lost a life.
    expect(t.state().players.every((p) => p.lives === 3)).toBe(true);
    expect(players).toHaveLength(3);
  });

  it("is only allowed until someone answers the prompt", () => {
    const t = setup();
    startGame(t, ["A", "B", "C"]);
    const first = t.state().turn!.playerId;
    t.room.pass(first); // the first player skips
    const second = t.state().turn!.playerId;
    t.room.submit(second, freeAnswers(t)[0]); // the second answers: it is now in play
    const third = t.state().turn!.playerId;
    t.room.pass(third);
    expect(t.eventsOf("passed")).toHaveLength(1);
    expect(t.state().turn!.playerId).toBe(third);
    expect(t.state().skipped).toEqual([first]);
  });

  it("still works after wrong guesses, since those don't put the prompt in play", () => {
    const t = setup();
    startGame(t, ["A", "B"]);
    const first = t.state().turn!.playerId;
    vi.advanceTimersByTime(200);
    t.room.submit(first, "zzzzzz");
    t.room.pass(first);
    expect(t.eventsOf("passed")).toHaveLength(1);
    expect(t.state().turn!.playerId).not.toBe(first);
  });

  it("ignores skips from players whose turn it isn't", () => {
    const t = setup();
    const players = startGame(t, ["A", "B", "C"]);
    const other = players.find((p) => p.id !== t.state().turn!.playerId)!;
    t.room.pass(other.id);
    expect(t.eventsOf("passed")).toHaveLength(0);
    expect(t.state().skipped).toEqual([]);
  });

  it("still costs a life if you run out of time instead of skipping", () => {
    const t = setup();
    startGame(t, ["A", "B", "C"]);
    t.room.pass(t.state().turn!.playerId);
    const second = t.state().turn!.playerId;
    vi.advanceTimersByTime(turnLength(t));
    expect(t.eventsOf("timeout")).toMatchObject([{ playerId: second, livesLeft: 2 }]);
  });

  it("finishes the skip if the last player left to decide disconnects", () => {
    const t = setup();
    startGame(t, ["A", "B", "C"]);
    t.room.pass(t.state().turn!.playerId);
    t.room.pass(t.state().turn!.playerId);
    const last = t.state().turn!.playerId;
    t.room.disconnect(last);
    expect(t.eventsOf("promptSkipped")).toHaveLength(1);
    vi.advanceTimersByTime(SKIP_BEAT_MS);
    expect(t.state().round).toBe(2);
  });

  it("lets a picky bot skip a fresh prompt on its own", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    t.room.addBot(ash.id, "picky");
    t.room.start(ash.id);
    vi.advanceTimersByTime(INTRO_MS);
    const bot = t.state().players.find((p) => p.bot)!;
    // Skip whenever it's Ash's turn; the bot skips by itself.
    for (let i = 0; i < 6 && t.eventsOf("promptSkipped").length === 0; i++) {
      if (t.state().turn?.playerId === ash.id) t.room.pass(ash.id);
      vi.advanceTimersByTime(1000);
    }
    expect(t.eventsOf("passed").some((e) => e.playerId === bot.id)).toBe(true);
    expect(t.eventsOf("promptSkipped")).toHaveLength(1);
  });
});

describe("Jirachi's blessing", () => {
  const current = (t: ReturnType<typeof setup>) => t.room.players.find((p) => p.id === t.state().turn!.playerId)!;

  it("fills the bar with the points of each correct answer", () => {
    const t = setup();
    startGame(t, ["A", "B"]);
    const p = current(t);
    expect(p.blessing).toBe(0);
    t.room.submit(p.id, freeAnswers(t)[0]);
    const entry = t.state().wall[0];
    expect(p.blessing).toBe(entry.points);
    expect(t.state().players.find((x) => x.id === p.id)!.blessing).toBe(entry.points);
    // Other players' bars are untouched.
    expect(t.room.players.find((x) => x.id !== p.id)!.blessing).toBe(0);
  });

  it("grants an extra life when the bar fills, and carries the surplus over", () => {
    const t = setup();
    startGame(t, ["A", "B"]);
    const p = current(t);
    p.blessing = BLESSING_THRESHOLD - 1;
    t.room.submit(p.id, freeAnswers(t)[0]);
    const points = t.state().wall[0].points;
    expect(p.lives).toBe(DEFAULT_SETTINGS.lives + 1);
    expect(p.blessing).toBe(points - 1);
    expect(t.eventsOf("blessed")).toEqual([{ type: "blessed", playerId: p.id, livesNow: DEFAULT_SETTINGS.lives + 1 }]);
  });

  it("does not bless a bar that isn't full", () => {
    const t = setup();
    startGame(t, ["A", "B"]);
    const p = current(t);
    p.blessing = BLESSING_THRESHOLD - 400;
    t.room.submit(p.id, freeAnswers(t)[0]);
    expect(p.lives).toBe(DEFAULT_SETTINGS.lives);
    expect(t.eventsOf("blessed")).toHaveLength(0);
  });

  it("stops at the bonus-life cap, then pays out when a life is lost", () => {
    const t = setup();
    startGame(t, ["A", "B"]);
    const p = current(t);
    const cap = DEFAULT_SETTINGS.lives + MAX_BONUS_LIVES;
    p.lives = cap;
    p.blessing = BLESSING_THRESHOLD * 3;
    t.room.submit(p.id, freeAnswers(t)[0]);
    expect(p.lives).toBe(cap);
    expect(p.blessing).toBe(BLESSING_THRESHOLD); // held, not lost
    expect(t.eventsOf("blessed")).toHaveLength(0);

    // Let that player run out of time on their next turn.
    while (t.state().turn && current(t) !== p) answerTurns(t, 1);
    vi.advanceTimersByTime(turnLength(t));
    expect(t.eventsOf("timeout").at(-1)!.livesLeft).toBe(cap - 1);
    expect(p.lives).toBe(cap); // Jirachi arrived straight away
    expect(p.blessing).toBe(0);
    expect(t.eventsOf("blessed")).toHaveLength(1);
  });

  it("starts every game with an empty bar", () => {
    const t = setup();
    const players = ["A", "B"].map((n) => t.room.join(n));
    for (const p of t.room.players) p.blessing = 1234;
    t.room.start(players[0].id);
    expect(t.room.players.every((p) => p.blessing === 0)).toBe(true);
  });
});

describe("disconnects", () => {
  it("skips a disconnected player's turn without costing a life", () => {
    const t = setup();
    startGame(t);
    const current = t.state().turn!.playerId;
    t.room.disconnect(current);
    expect(t.eventsOf("skipped")).toEqual([{ type: "skipped", playerId: current }]);
    expect(t.state().turn!.playerId).not.toBe(current);
    expect(t.state().players.find((p) => p.id === current)!.lives).toBe(3);
  });

  it("lets a player rejoin with the same nickname within 60 s", () => {
    const t = setup();
    const [ash] = startGame(t);
    t.room.disconnect(ash.id);
    vi.advanceTimersByTime(30_000);
    const back = t.room.join("ASH");
    expect(back.id).toBe(ash.id);
    expect(t.state().players.find((p) => p.id === ash.id)!.connected).toBe(true);
  });

  it("eliminates players who stay away longer than 60 s", () => {
    const t = setup();
    const [ash] = startGame(t);
    t.room.disconnect(ash.id);
    vi.advanceTimersByTime(60_001);
    expect(t.state().players.find((p) => p.id === ash.id)!.eliminated).toBe(true);
    expect(() => t.room.join("Ash")).toThrow(/taken/);
  });

  it("lets a late arrival watch, then sits them on play again", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    t.room.join("Misty");
    t.room.start(ash.id);
    const brock = t.room.join("Brock");
    expect(t.state().spectators.map((s) => s.nickname)).toEqual(["Brock"]);
    expect(t.state().players.map((p) => p.nickname)).toEqual(["Ash", "Misty"]);
    t.room.submit(brock.id, "Pikachu");
    expect(t.state().wall).toEqual([]);

    vi.advanceTimersByTime(INTRO_MS);
    for (let i = 0; i < 20 && t.state().phase !== "gameOver"; i++) timeOut(t);
    expect(t.state().phase).toBe("gameOver");
    expect(t.state().spectators).toHaveLength(1);

    t.room.playAgain(ash.id);
    expect(t.state().phase).toBe("lobby");
    expect(t.state().spectators).toEqual([]);
    const seated = t.state().players.find((p) => p.nickname === "Brock");
    expect(seated?.id).toBe(brock.id);
    expect(seated?.ready).toBe(false);
    expect(seated?.connected).toBe(true);
  });

  it("passes host to someone else when the host drops", () => {
    const t = setup();
    const [ash, misty] = [t.room.join("Ash"), t.room.join("Misty")];
    expect(t.state().players.find((p) => p.id === misty.id)!.ready).toBe(false);
    t.room.disconnect(ash.id);
    expect(t.state().hostId).toBe(misty.id);
    expect(t.state().players.find((p) => p.id === misty.id)!.ready).toBe(true);
  });

  it("resumes a paused game when someone comes back", () => {
    const t = setup();
    const [a, b] = startGame(t, ["A", "B"]);
    t.room.disconnect(a.id);
    t.room.disconnect(b.id);
    expect(t.state().turn).toBeNull();
    t.room.join("A");
    expect(t.state().turn!.playerId).toBe(a.id);
  });
});

describe("anti-cheat", () => {
  it("never puts the answer key in room snapshots", () => {
    const t = setup(5);
    startGame(t);
    const s = t.state();
    const json = JSON.stringify(s);
    expect(json).not.toMatch(/qualifiers|"answers":\[/);
    const unclaimed = freeAnswers(t).filter((n) => n.length > 5 && !s.prompt!.text.includes(n));
    for (const name of unclaimed.slice(0, 25)) expect(json).not.toContain(`"${name}"`);
  });
});

describe("play again", () => {
  it("returns everyone to the lobby with fresh stats", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    const misty = t.room.join("Misty");
    t.room.setReady(misty.id, true);
    t.room.start(ash.id);
    vi.advanceTimersByTime(INTRO_MS);
    for (let i = 0; i < 20 && t.state().phase !== "gameOver"; i++) timeOut(t);
    expect(t.state().phase).toBe("gameOver");
    t.room.playAgain(ash.id);
    const s = t.state();
    expect(s.phase).toBe("lobby");
    expect(s.players.every((p) => p.lives === 3 && p.points === 0 && !p.eliminated)).toBe(true);
    expect(s.players.find((p) => p.id === ash.id)?.ready).toBe(true);
    expect(s.players.find((p) => p.id === misty.id)?.ready).toBe(false);
    expect(s.code).toBe("TEST");
  });

  it("lets guests ask for a rematch; only the host can open the lobby", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    const misty = t.room.join("Misty");
    t.room.start(ash.id);
    const brock = t.room.join("Brock");
    vi.advanceTimersByTime(INTRO_MS);
    for (let i = 0; i < 20 && t.state().phase !== "gameOver"; i++) timeOut(t);
    expect(t.state().phase).toBe("gameOver");

    expect(() => t.room.askRematch(ash.id)).toThrow(/host/);
    t.room.askRematch(misty.id);
    expect(t.state().rematchAsks).toEqual([misty.id]);
    t.room.askRematch(misty.id);
    t.room.askRematch(brock.id);
    expect(t.state().rematchAsks).toEqual([misty.id, brock.id]);

    t.room.playAgain(misty.id);
    expect(t.state().phase).toBe("gameOver");
    t.room.playAgain(ash.id);
    expect(t.state().phase).toBe("lobby");
    expect(t.state().rematchAsks).toEqual([]);
  });
});
