import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDataset } from "../src/engine/dataset";
import { judgeAnswer } from "../src/engine/matcher";
import { generatePrompt, type Prompt } from "../src/engine/prompts/generate";
import { mulberry32 } from "../src/engine/random";
import { BOT_KIND_IDS, type GameEvent, type RoomState } from "../src/shared/protocol";
import { planTurn, typo } from "../server/bots";
import { INTRO_MS, Room, RoomError } from "../server/room";

const ds = getDataset();

function setup(seed = 1) {
  const events: GameEvent[] = [];
  let state: RoomState | null = null;
  const room = new Room("TEST", {
    ds,
    rng: mulberry32(seed),
    io: { broadcastState: (r) => (state = r.snapshot()), emit: (e) => events.push(e) },
  });
  return {
    room,
    events,
    state: () => state!,
    prompt: () => (room as unknown as { prompt: Prompt }).prompt,
    eventsOf: <T extends GameEvent["type"]>(type: T) =>
      events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type),
  };
}

type T = ReturnType<typeof setup>;

const freeAnswers = (t: T) => {
  const used = new Set(t.state().wall.map((w) => w.name));
  return [...t.prompt().key.answers].map((id) => ds.get(id)!.name).filter((n) => !used.has(n));
};

/** Play the human's turns (always right) and let fake time run until `done`. */
function drive(t: T, humanId: string, done: () => boolean, maxSteps = 2000) {
  for (let i = 0; i < maxSteps && !done(); i++) {
    const s = t.state();
    if (s.phase === "turn" && s.turn?.playerId === humanId) {
      t.room.submit(humanId, freeAnswers(t)[0]);
      vi.advanceTimersByTime(130);
    } else {
      vi.advanceTimersByTime(250);
    }
  }
  expect(done()).toBe(true);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("adding bots", () => {
  it("lets the host add and remove bots in the lobby", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    t.room.addBot(ash.id, "whiz");
    t.room.addBot(ash.id, "sleepy");
    const bots = t.state().players.filter((p) => p.bot);
    expect(bots.map((b) => b.bot)).toEqual(["whiz", "sleepy"]);
    expect(bots.every((b) => b.connected && b.lives === 3)).toBe(true);
    expect(new Set(t.state().players.map((p) => p.nickname)).size).toBe(3);
    expect(new Set(t.state().players.map((p) => p.mascot)).size).toBe(3);

    t.room.removeBot(ash.id, bots[0].id);
    expect(t.state().players.filter((p) => p.bot)).toHaveLength(1);
    // Removing a human this way is not allowed.
    t.room.removeBot(ash.id, ash.id);
    expect(t.state().players.some((p) => p.id === ash.id)).toBe(true);
  });

  it("is host-only, lobby-only, and respects the room cap", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    const misty = t.room.join("Misty");
    expect(() => t.room.addBot(misty.id, "whiz")).toThrow(RoomError);
    t.room.addBot(ash.id, "whiz");
    t.room.removeBot(misty.id, t.state().players.find((p) => p.bot)!.id);
    expect(t.state().players.filter((p) => p.bot)).toHaveLength(1);

    for (let i = 0; i < 5; i++) t.room.addBot(ash.id, "casual");
    expect(t.state().players).toHaveLength(8);
    expect(() => t.room.addBot(ash.id, "casual")).toThrow(/full/);

    const solo = setup();
    const host = solo.room.join("Host");
    solo.room.addBot(host.id, "whiz");
    solo.room.start(host.id);
    expect(() => solo.room.addBot(host.id, "whiz")).toThrow(/lobby/);
  });

  it("lets one human start a game against a bot", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    expect(() => t.room.start(ash.id)).toThrow(/at least 2/);
    t.room.addBot(ash.id, "whiz");
    t.room.start(ash.id);
    expect(t.state().phase).toBe("intro");
  });

  it("never makes a bot the host, and treats a bots-only room as empty", () => {
    const t = setup();
    const ash = t.room.join("Ash");
    t.room.addBot(ash.id, "whiz");
    expect(t.room.isEmpty()).toBe(false);
    t.room.disconnect(ash.id);
    expect(t.state().players.find((p) => p.id === t.room.hostId)?.bot).toBeNull();
    t.room.remove(ash.id);
    expect(t.room.isEmpty()).toBe(true);
    expect(t.room.humansConnected()).toBe(0);
  });
});

describe("bots playing", () => {
  it("a whiz bot takes its turns and claims real answers", () => {
    const t = setup(3);
    const ash = t.room.join("Ash");
    t.room.addBot(ash.id, "whiz");
    t.room.start(ash.id);
    const bot = t.state().players.find((p) => p.bot)!;

    drive(t, ash.id, () => t.eventsOf("accepted").filter((e) => e.entry.playerId === bot.id).length >= 3);
    const mine = t.eventsOf("accepted").filter((e) => e.entry.playerId === bot.id);
    // Everything it claimed genuinely satisfied the prompt, and the bot got paid for it.
    expect(mine.every((e) => e.entry.points >= 100)).toBe(true);
    expect(t.state().players.find((p) => p.id === bot.id)!.points).toBeGreaterThan(0);
    expect(t.eventsOf("attempt").filter((e) => e.playerId === bot.id)).toHaveLength(0);
  });

  it("shows the bot typing before it answers", () => {
    const t = setup(3);
    const ash = t.room.join("Ash");
    t.room.addBot(ash.id, "whiz");
    t.room.start(ash.id);
    const bot = t.state().players.find((p) => p.bot)!;
    drive(t, ash.id, () => t.eventsOf("accepted").some((e) => e.entry.playerId === bot.id));
    expect(t.eventsOf("typing").some((e) => e.playerId === bot.id)).toBe(true);
  });

  it("a sleepy bot times out, loses hearts, and is eliminated", () => {
    const t = setup(5);
    const ash = t.room.join("Ash");
    t.room.addBot(ash.id, "sleepy");
    t.room.start(ash.id);
    const bot = t.state().players.find((p) => p.bot)!;

    drive(t, ash.id, () => t.state().phase === "gameOver");
    const timeouts = t.eventsOf("timeout").filter((e) => e.playerId === bot.id);
    expect(timeouts.map((e) => e.livesLeft)).toEqual([2, 1, 0]);
    expect(t.state().results?.winnerId).toBe(ash.id);
  });

  it("a clumsy bot makes every kind of mistake", () => {
    const t = setup(7);
    const ash = t.room.join("Ash");
    t.room.addBot(ash.id, "clumsy");
    t.room.updateSettings(ash.id, { turnSeconds: 20 });
    t.room.start(ash.id);
    const bot = t.state().players.find((p) => p.bot)!;

    drive(t, ash.id, () => {
      const seen = new Set(t.eventsOf("attempt").filter((e) => e.playerId === bot.id).map((e) => e.status));
      return seen.has("wrong") && seen.has("duplicate");
    });
  });

  it("stops (and waits) when the last human drops, then resumes on return", () => {
    const t = setup(2);
    const ash = t.room.join("Ash");
    t.room.addBot(ash.id, "whiz");
    t.room.start(ash.id);
    vi.advanceTimersByTime(INTRO_MS);

    t.room.disconnect(ash.id);
    vi.advanceTimersByTime(30_000);
    expect(t.state().turn).toBeNull();
    expect(t.eventsOf("timeout")).toHaveLength(0);

    const back = t.room.join("Ash", (t.room.players.find((p) => p.id === ash.id) as unknown as { token: string }).token);
    expect(back.id).toBe(ash.id);
    expect(t.state().turn).not.toBeNull();
  });

  it("keeps bots through Play again", () => {
    const t = setup(5);
    const ash = t.room.join("Ash");
    t.room.addBot(ash.id, "sleepy");
    t.room.start(ash.id);
    drive(t, ash.id, () => t.state().phase === "gameOver");
    t.room.playAgain(ash.id);
    expect(t.state().phase).toBe("lobby");
    const bot = t.state().players.find((p) => p.bot)!;
    expect(bot).toMatchObject({ connected: true, lives: 3, eliminated: false, points: 0, ready: true });
  });
});

describe("bot brains", () => {
  const prompt = (seed: number) => generatePrompt(ds, { rng: mulberry32(seed), gens: { min: 1, max: 9 } })!;

  it("every plan lands before the deadline, even on shrunken 4 s turns", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const p = prompt(seed);
      for (const kind of BOT_KIND_IDS) {
        for (const turnMs of [4000, 10_000]) {
          const steps = planTurn(kind, { ds, prompt: p, used: new Set(), turnMs, rng: mulberry32(seed * 7) });
          expect(steps.every((s) => s.at < turnMs - 500)).toBe(true);
          expect(steps.map((s) => s.at)).toEqual([...steps.map((s) => s.at)].sort((a, b) => a - b));
          // Submissions are spaced enough to clear the server's rate limit.
          const subs = steps.filter((s) => s.submit).map((s) => s.at);
          subs.forEach((at, i) => i && expect(at - subs[i - 1]).toBeGreaterThanOrEqual(150));
        }
      }
    }
  });

  it("whiz answers with something the matcher accepts", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const p = prompt(seed);
      const steps = planTurn("whiz", { ds, prompt: p, used: new Set(), turnMs: 10_000, rng: mulberry32(seed) });
      const submit = steps.find((s) => s.submit)!;
      expect(judgeAnswer(ds, p.key, submit.text, new Set()).status).toBe("accepted");
    }
  });

  it("clumsy tries a wrong answer, then a duplicate, then a (typo'd) right one", () => {
    const p = prompt(11);
    const first = [...p.key.answers][0];
    const used = new Set([first]);
    const subs = planTurn("clumsy", { ds, prompt: p, used, turnMs: 20_000, rng: mulberry32(4) }).filter((s) => s.submit);
    expect(subs).toHaveLength(3);
    expect(judgeAnswer(ds, p.key, subs[0].text, used).status).toBe("wrong");
    expect(judgeAnswer(ds, p.key, subs[1].text, used).status).toBe("duplicate");
    expect(["accepted", "unknown"]).toContain(judgeAnswer(ds, p.key, subs[2].text, used).status);
  });

  it("sleepy never answers", () => {
    expect(planTurn("sleepy", { ds, prompt: prompt(1), used: new Set(), turnMs: 10_000, rng: mulberry32(1) })).toEqual([]);
  });

  it("typo() changes long names slightly and leaves short ones alone", () => {
    expect(typo("Ash", () => 0.5)).toBe("Ash");
    const t = typo("Charizard", mulberry32(1));
    expect(t).not.toBe("Charizard");
    expect(Math.abs(t.length - "Charizard".length)).toBeLessThanOrEqual(1);
  });
});
