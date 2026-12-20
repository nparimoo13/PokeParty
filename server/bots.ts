import type { Dataset, Entity } from "../src/engine/dataset";
import type { Prompt } from "../src/engine/prompts/generate";
import type { BotKind } from "../src/shared/protocol";

/** One thing a bot does during its turn, `at` ms after the turn starts. */
export type BotStep = { at: number; text: string; submit: boolean };

export type BotContext = {
  ds: Dataset;
  prompt: Prompt;
  used: ReadonlySet<string>;
  turnMs: number;
  rng: () => number;
};

export const BOT_NAMES = [
  "Brock", "Erika", "Sabrina", "Blaine", "Giovanni", "Lorelei", "Bruno", "Agatha",
  "Cynthia", "Steven", "Wallace", "Iris", "Diantha", "Leon", "Nemona", "Roark",
];

/** Leave room for the network and for the server's own deadline. */
const SAFETY_MS = 700;
const MIN_GAP_MS = 450;

const between = (rng: () => number, lo: number, hi: number) => lo + rng() * (hi - lo);

/** A correct answer, biased toward the famous ones the way a person would be. */
function correctAnswer(ctx: BotContext): Entity | null {
  const left = [...ctx.prompt.key.answers].filter((id) => !ctx.used.has(id));
  if (!left.length) return null;
  const ents = left.map((id) => ctx.ds.get(id)!).sort((a, b) => b.fame - a.fame);
  return ents[Math.floor(ctx.rng() ** 2 * ents.length)];
}

/** A real thing from the right domain that does NOT satisfy the prompt. */
function wrongAnswer(ctx: BotContext): string | null {
  const pool = ctx.ds.byDomain.get(ctx.prompt.domain) ?? [];
  for (let i = 0; i < 40; i++) {
    const e = pool[Math.floor(ctx.rng() * pool.length)];
    if (e && !ctx.prompt.key.qualifiers.has(e.id)) return e.name;
  }
  return null;
}

function duplicateAnswer(ctx: BotContext): string | null {
  const used = [...ctx.used];
  if (!used.length) return null;
  return ctx.ds.get(used[Math.floor(ctx.rng() * used.length)])?.name ?? null;
}

/** Drop a letter or swap two neighbours, the way a fast thumb would. */
export function typo(name: string, rng: () => number): string {
  if (name.length < 6) return name;
  const i = 1 + Math.floor(rng() * (name.length - 3));
  if (rng() < 0.5) return name.slice(0, i) + name.slice(i + 1);
  return name.slice(0, i) + name[i + 1] + name[i] + name.slice(i + 2);
}

/** Typing preview, then the submit: three growing prefixes just before `at`. */
function typed(text: string, at: number): BotStep[] {
  const steps: BotStep[] = [];
  const cuts = [0.4, 0.75];
  cuts.forEach((c, i) => {
    const t = at - 420 + i * 200;
    if (t > 150) steps.push({ at: t, text: text.slice(0, Math.max(1, Math.round(text.length * c))), submit: false });
  });
  steps.push({ at, text, submit: true });
  return steps;
}

/**
 * Decide what a bot does with its turn. Pure: all randomness comes from `ctx.rng`, so a seeded
 * rng gives a reproducible bot. Steps are returned in time order and all land before the deadline.
 */
export function planTurn(kind: BotKind, ctx: BotContext): BotStep[] {
  const limit = Math.max(MIN_GAP_MS, ctx.turnMs - SAFETY_MS);
  const rng = ctx.rng;
  const steps: BotStep[] = [];
  let t = 0;
  // Shrunken late-game turns (4 s) get proportionally quicker thinking so multi-step bots still fit.
  const pace = Math.min(1, limit / 6000);
  /** Queue a submission; returns false once it wouldn't fit before the deadline. */
  const say = (text: string | null, thinkLo: number, thinkHi: number): boolean => {
    if (!text) return false;
    t += between(rng, thinkLo * pace, thinkHi * pace);
    if (t > limit) return false;
    steps.push(...typed(text, Math.round(t)));
    t += MIN_GAP_MS;
    return true;
  };
  const right = () => correctAnswer(ctx)?.name ?? null;

  switch (kind) {
    case "sleepy":
      return [];

    case "whiz":
      say(right(), 500, 1400);
      break;

    case "picky": // the skipping happens in Room; once a prompt is in play it answers like casual
    case "casual": {
      const roll = rng();
      if (roll >= 0.88) return []; // blanks and runs out the clock
      const slow = [Math.min(1500, limit * 0.3), limit * 0.75] as const;
      if (roll >= 0.65) say(wrongAnswer(ctx), ...slow); // fumbles first, may still recover
      const answer = right();
      say(answer && rng() < 0.3 ? typo(answer, rng) : answer, 800, Math.max(900, limit * 0.55));
      break;
    }

    case "clumsy": {
      say(wrongAnswer(ctx), 700, 1100);
      say(duplicateAnswer(ctx), 500, 800);
      const answer = right();
      say(answer ? typo(answer, rng) : null, 600, 900);
      break;
    }
  }

  // Never let an answer slip past the deadline: squeeze whatever's left to the end.
  return steps.filter((s) => s.at <= limit);
}
