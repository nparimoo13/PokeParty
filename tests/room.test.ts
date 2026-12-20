import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDataset } from "../src/engine/dataset";
import type { Prompt } from "../src/engine/prompts/generate";
import { mulberry32 } from "../src/engine/random";
import type { GameEvent, RoomState } from "../src/shared/protocol";
import { INTRO_MS, LATENCY_GRACE_MS, ROTATE_INTRO_MS, Room, RoomError, TIMEOUT_BEAT_MS } from "../server/room";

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

  it("clamps settings and ignores non-hosts", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    const misty = t.room.join("Misty");
    t.room.updateSettings(misty.id, { lives: 5 });
    expect(t.state().settings.lives).toBe(3);
    t.room.updateSettings(ash.id, { lives: 99, turnSeconds: 1, gens: { min: 4, max: 2 }, categories: [] });
    expect(t.state().settings).toMatchObject({ lives: 5, turnSeconds: 5, gens: { min: 2, max: 4 } });
    expect(t.state().settings.categories.length).toBeGreaterThan(0);
  });
});

describe("turns", () => {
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

  it("takes a life when the timer runs out, then rotates to a fresh prompt", () => {
    const t = setup();
    const players = startGame(t);
    const first = t.state().turn!.playerId;
    const firstPrompt = t.state().prompt!.text;
    t.room.submit(first, freeAnswers(t)[0]);
    const second = t.state().turn!.playerId;
    vi.advanceTimersByTime(turnLength(t));

    const [timeout] = t.eventsOf("timeout");
    expect(timeout).toMatchObject({ type: "timeout", playerId: second, livesLeft: 2 });
    // The retired prompt's answers are revealed: real, unclaimed answers to that prompt.
    expect(timeout.couldHaveSaid.length).toBeGreaterThan(0);
    expect(timeout.couldHaveSaid.every((n) => freeAnswers(t).includes(n))).toBe(true);
    expect(t.state().turn).toBeNull();

    vi.advanceTimersByTime(TIMEOUT_BEAT_MS);
    const s = t.state();
    expect(s.phase).toBe("intro");
    expect(s.round).toBe(2);
    expect(s.prompt!.text).not.toBe(firstPrompt);
    expect(s.wall).toHaveLength(0);
    expect(s.phaseDurationMs).toBe(ROTATE_INTRO_MS);

    // The player after the one who timed out opens the new prompt.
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

  it("shrinks the timer by 0.5 s per full rotation, down to 4 s", () => {
    const t = setup();
    startGame(t, ["A", "B"]);
    const durations: number[] = [];
    for (let i = 0; i < 30; i++) {
      durations.push(t.state().turn!.durationMs);
      t.room.submit(t.state().turn!.playerId, freeAnswers(t)[0]);
      vi.advanceTimersByTime(200);
      if (t.state().phase !== "turn") break;
    }
    expect(durations.slice(0, 5)).toEqual([10_000, 10_000, 9_500, 9_500, 9_000]);
    expect(Math.min(...durations)).toBeGreaterThanOrEqual(4_000);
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
    expect(t.eventsOf("exhausted")).toHaveLength(1);
    expect(t.state().phase).toBe("roundOver");
    vi.advanceTimersByTime(3500);
    expect(t.state().phase).toBe("intro");
    expect(t.state().round).toBe(2);
    expect(t.state().prompt!.text).not.toBe(firstPrompt);
    expect(t.state().wall).toHaveLength(0);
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
    expect(() => t.room.join("Ash")).toThrow(/already running/);
  });

  it("passes host to someone else when the host drops", () => {
    const t = setup();
    const [ash, misty] = [t.room.join("Ash"), t.room.join("Misty")];
    t.room.disconnect(ash.id);
    expect(t.state().hostId).toBe(misty.id);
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
    const [ash] = startGame(t, ["Ash", "Misty"]);
    for (let i = 0; i < 20 && t.state().phase !== "gameOver"; i++) timeOut(t);
    expect(t.state().phase).toBe("gameOver");
    t.room.playAgain(ash.id);
    const s = t.state();
    expect(s.phase).toBe("lobby");
    expect(s.players.every((p) => p.lives === 3 && p.points === 0 && !p.eliminated)).toBe(true);
    expect(s.code).toBe("TEST");
  });
});
