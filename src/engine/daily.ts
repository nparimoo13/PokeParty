import { DIFFICULTY_CATEGORIES } from "../shared/categories";
import { DAILY_PROMPT_COUNT, dateSeed, shuffleInPlace } from "../shared/daily";
import type { DailyHit, DailyPackPayload } from "../shared/daily";
import type { PublicPrompt } from "../shared/protocol";
import { getDataset, type Dataset } from "./dataset";
import { judgeAnswer } from "./matcher";
import { mulberry32 } from "./random";
import { generatePrompt, scoreAnswer, type Prompt } from "./prompts/generate";

const packCache = new Map<string, Prompt[]>();

/** Party night, all gens: friendly enough to be a daily habit, still the same game. */
function generateOpts(rng: () => number, avoid: ReadonlySet<string>, categories = DIFFICULTY_CATEGORIES.party) {
  return {
    categories,
    gens: { min: 1, max: 9 },
    difficulty: "party" as const,
    rng,
    avoid,
    maxTries: 60,
  };
}

export function buildDailyPack(ds: Dataset, date: string): Prompt[] {
  const rng = mulberry32(dateSeed(date));
  const cats = shuffleInPlace([...DIFFICULTY_CATEGORIES.party], rng);
  const avoid = new Set<string>();
  const prompts: Prompt[] = [];

  for (const category of cats) {
    if (prompts.length >= DAILY_PROMPT_COUNT) break;
    const prompt = generatePrompt(ds, generateOpts(rng, avoid, [category]));
    if (!prompt) continue;
    avoid.add(prompt.text);
    prompts.push(prompt);
  }

  while (prompts.length < DAILY_PROMPT_COUNT) {
    const prompt = generatePrompt(ds, generateOpts(rng, avoid));
    if (!prompt) break;
    avoid.add(prompt.text);
    prompts.push(prompt);
  }

  if (prompts.length < DAILY_PROMPT_COUNT) {
    throw new Error(`Daily pack ${date} only built ${prompts.length} prompts.`);
  }
  return prompts;
}

export function dailyPack(date: string, ds: Dataset = getDataset()): Prompt[] {
  const hit = packCache.get(date);
  if (hit) return hit;
  const pack = buildDailyPack(ds, date);
  packCache.set(date, pack);
  if (packCache.size > 4) {
    const first = packCache.keys().next().value;
    if (first) packCache.delete(first);
  }
  return pack;
}

export function publicDailyPrompt(prompt: Prompt): PublicPrompt {
  return {
    text: prompt.text,
    scope: prompt.scope,
    category: prompt.category,
    domain: prompt.domain,
    total: prompt.key.answers.size,
  };
}

export function publicDailyPack(date: string, ds?: Dataset): DailyPackPayload {
  return { date, prompts: dailyPack(date, ds).map(publicDailyPrompt) };
}

export type DailyGuess =
  | { status: "accepted"; hit: DailyHit }
  | { status: "wrong" | "duplicate" | "unknown"; name: string | null };

export function guessDaily(date: string, index: number, text: string, ds: Dataset = getDataset()): DailyGuess {
  const pack = dailyPack(date, ds);
  const prompt = pack[index];
  if (!prompt) throw new Error("That prompt is not in today's pack.");
  const verdict = judgeAnswer(ds, prompt.key, text, new Set());
  if (verdict.status !== "accepted") {
    return { status: verdict.status, name: "entity" in verdict ? verdict.entity.name : null };
  }
  const score = scoreAnswer(prompt, verdict.entity.id);
  return {
    status: "accepted",
    hit: {
      name: verdict.entity.name,
      sprite: verdict.entity.sprite,
      domain: verdict.entity.domain,
      points: score.points,
      tier: score.tier,
    },
  };
}
