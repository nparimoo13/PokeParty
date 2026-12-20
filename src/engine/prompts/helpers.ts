import { isFullGenRange, type GenRange } from "../../shared/categories";
import type { EvoMethod, PokemonForm, PokemonRecord, StatKey } from "../data-types";
import { REGION_GEN, type LoreFileId } from "../dataset";
import type { PromptContext } from "./types";

export const STAT_KEYS: StatKey[] = ["hp", "atk", "def", "spa", "spd", "spe"];
export const STAT_LABEL: Record<StatKey, string> = {
  hp: "HP",
  atk: "Attack",
  def: "Defense",
  spa: "Sp. Atk",
  spd: "Sp. Def",
  spe: "Speed",
};

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const typeLabel = (t: string) => cap(t);
export const EGG_GROUP_LABEL: Record<string, string> = {
  monster: "Monster", water1: "Water 1", water2: "Water 2", water3: "Water 3", bug: "Bug",
  flying: "Flying", ground: "Field", fairy: "Fairy", plant: "Grass", humanshape: "Human-Like",
  mineral: "Mineral", indeterminate: "Amorphous", dragon: "Dragon", "no-eggs": "Undiscovered",
};
/** "a Fire-type", "an Ice-type". */
export const aType = (t: string) => `${/^[aeiou]/i.test(t) ? "an" : "a"} ${typeLabel(t)}-type`;

export function pick<T>(rng: () => number, items: readonly T[]): T | null {
  return items.length ? items[Math.floor(rng() * items.length)] : null;
}

export function randInt(rng: () => number, lo: number, hi: number) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

export const inGens = (gen: number, g: GenRange) => gen >= g.min && gen <= g.max;

export function gensInRange(ctx: PromptContext, from = 1): number[] {
  const out: number[] = [];
  for (let g = Math.max(from, ctx.gens.min); g <= ctx.gens.max; g++) out.push(g);
  return out;
}

export function speciesInRange(ctx: PromptContext): PokemonRecord[] {
  return ctx.ds.pokemon.filter((p) => inGens(p.gen, ctx.gens));
}

/** A battle-relevant view shared by species and their regional forms. */
export type MonView = {
  id: string;
  gen: number;
  types: string[];
  abilities: string[];
  hiddenAbilities: string[];
  species: PokemonRecord;
  form?: PokemonForm;
};

/** Species plus regional forms, each filtered by the generation it debuted in. */
export function monViews(ctx: PromptContext): MonView[] {
  const out: MonView[] = [];
  for (const p of ctx.ds.pokemon) {
    if (inGens(p.gen, ctx.gens)) {
      out.push({ id: `pokemon:${p.slug}`, gen: p.gen, types: p.types, abilities: p.abilities, hiddenAbilities: p.hiddenAbilities, species: p });
    }
    for (const f of p.forms) {
      const gen = REGION_GEN[f.region];
      if (!inGens(gen, ctx.gens)) continue;
      out.push({ id: `pokemon:${f.slug}`, gen, types: f.types, abilities: f.abilities, hiddenAbilities: f.hiddenAbilities, species: p, form: f });
    }
  }
  return out;
}

export const speciesId = (p: PokemonRecord) => `pokemon:${p.slug}`;

/** Pre-evolutions whose evolution (to a species also in range) matches `pred`. */
export function evolvesVia(ctx: PromptContext, pred: (m: EvoMethod) => boolean): string[] {
  const out: string[] = [];
  for (const p of speciesInRange(ctx)) {
    const ok = p.evolvesInto.some((childId) => {
      const child = ctx.ds.speciesById.get(childId);
      return child && inGens(child.gen, ctx.gens) && child.evolution.some(pred);
    });
    if (ok) out.push(speciesId(p));
  }
  return out;
}

/**
 * Pick a threshold so that roughly `rank` answers clear it.
 * `values` sorted best-first; `dir` says whether answers are ≥ or ≤ the threshold.
 */
export function thresholdAtRank(values: number[], rank: number, step: number, dir: "atLeast" | "atMost"): number | null {
  if (!values.length) return null;
  const v = values[Math.min(rank, values.length - 1)];
  const n = dir === "atLeast" ? Math.floor(v / step) * step : Math.ceil(v / step) * step;
  return n > 0 ? n : null;
}

export function sortedDesc(values: number[]) {
  return [...values].sort((a, b) => b - a);
}

export function sortedAsc(values: number[]) {
  return [...values].sort((a, b) => a - b);
}

/** Group items by key and return keys whose group size falls inside [min, max]. */
export function keysWithCount<T>(items: T[], keysOf: (item: T) => string[], min: number, max = Infinity): string[] {
  const counts = new Map<string, number>();
  for (const it of items) for (const k of new Set(keysOf(it))) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [...counts].filter(([, n]) => n >= min && n <= max).map(([k]) => k).sort();
}

/**
 * Entities in a lore list. Under a generation filter, only entries tagged with a region
 * from those generations count; untagged (spin-off / anime) entries need the full range.
 */
export function loreMembers(ctx: PromptContext, file: LoreFileId, region?: string): string[] {
  const full = isFullGenRange(ctx.gens);
  const out = new Set<string>();
  for (const m of ctx.ds.lore.get(file) ?? []) {
    if (region && !m.regions.includes(region)) continue;
    if (!full && !m.regions.some((r) => REGION_GEN[r] !== undefined && inGens(REGION_GEN[r], ctx.gens))) continue;
    out.add(m.entityId);
  }
  return [...out];
}

/** Regions (from the curated tags) with at least `min` entries in a lore list, within range. */
export function loreRegions(ctx: PromptContext, file: LoreFileId, min: number): string[] {
  const counts = new Map<string, Set<string>>();
  for (const m of ctx.ds.lore.get(file) ?? []) {
    for (const r of m.regions) {
      if (REGION_GEN[r] === undefined || !inGens(REGION_GEN[r], ctx.gens)) continue;
      counts.set(r, (counts.get(r) ?? new Set()).add(m.entityId));
    }
  }
  return [...counts].filter(([, s]) => s.size >= min).map(([r]) => r).sort();
}
