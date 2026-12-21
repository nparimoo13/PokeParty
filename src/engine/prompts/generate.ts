import {
  ALL_CATEGORY_IDS,
  DIFFICULTY_RANK,
  genRangeLabel,
  type CategoryId,
  type DifficultyId,
  type GenRange,
} from "../../shared/categories";
import type { Dataset, Domain } from "../dataset";
import { buildAnswerKey, type AnswerKey } from "../matcher";
import { rarityInPool, rarityPoints, rarityTier, type RarityTier, type UsageLookup } from "../rarity";
import { TEMPLATES } from "./templates";
import type { PromptContext, PromptTemplate } from "./types";

/** A concrete, server-only prompt. Clients only ever see `text`, `scope` and `category`. */
export type Prompt = {
  templateId: string;
  category: CategoryId;
  domain: Domain;
  text: string;
  scope: string | null;
  key: AnswerKey;
  pool: { id: string; fame: number }[];
};

export type GenerateOptions = {
  categories?: CategoryId[];
  gens: GenRange;
  /** Caps how hard a prompt can be. Omit to allow the full set (used by tests and reports). */
  difficulty?: DifficultyId;
  rng?: () => number;
  /** Prompt texts to avoid (recently used in this room). */
  avoid?: ReadonlySet<string>;
  maxTries?: number;
};

const GEN_SCOPED: ReadonlySet<Domain> = new Set(["pokemon", "move", "ability", "character", "team", "place", "region"]);

/** Build a prompt from one template, or null if the params/answers don't pass. */
export function instantiate<P>(template: PromptTemplate<P>, ctx: PromptContext, params?: P): Prompt | null {
  const p = params ?? template.generateParams(ctx);
  if (p == null) return null;
  const key = buildAnswerKey(ctx.ds, template.domain, template.validAnswers(p, ctx));
  if (key.answers.size < template.minAnswers) return null;
  return {
    templateId: template.id,
    category: template.category,
    domain: template.domain,
    text: template.text(p, ctx),
    scope: GEN_SCOPED.has(template.domain) ? genRangeLabel(ctx.gens) : null,
    key,
    pool: [...key.answers].map((id) => ({ id, fame: ctx.ds.get(id)?.fame ?? 0.5 })),
  };
}

/**
 * Pick a random category, then a random template in it, until one yields enough answers.
 * Choosing the category first keeps big categories from crowding out small ones.
 */
export function generatePrompt(ds: Dataset, opts: GenerateOptions): Prompt | null {
  const rng = opts.rng ?? Math.random;
  const ctx: PromptContext = { ds, gens: opts.gens, rng };
  const wanted = new Set(opts.categories?.length ? opts.categories : ALL_CATEGORY_IDS);
  const maxRank = DIFFICULTY_RANK[opts.difficulty ?? "hard"];
  const byCategory = new Map<CategoryId, PromptTemplate<unknown>[]>();
  for (const t of TEMPLATES) {
    if (!wanted.has(t.category)) continue;
    if (DIFFICULTY_RANK[t.difficulty] > maxRank) continue;
    byCategory.set(t.category, [...(byCategory.get(t.category) ?? []), t]);
  }
  const categories = [...byCategory.keys()];
  if (!categories.length) return null;

  const maxTries = opts.maxTries ?? 80;
  let fallback: Prompt | null = null;
  for (let i = 0; i < maxTries; i++) {
    const cat = categories[Math.floor(rng() * categories.length)];
    const list = byCategory.get(cat)!;
    const prompt = instantiate(list[Math.floor(rng() * list.length)], ctx);
    if (!prompt) continue;
    if (opts.avoid?.has(prompt.text)) {
      fallback ??= prompt;
      continue;
    }
    return prompt;
  }
  return fallback;
}

export type ScoredAnswer = { rarity: number; points: number; tier: RarityTier };

export function scoreAnswer(prompt: Prompt, entityId: string, usage?: UsageLookup): ScoredAnswer {
  const rarity = rarityInPool(entityId, prompt.pool, usage);
  return { rarity, points: rarityPoints(rarity), tier: rarityTier(rarity) };
}
