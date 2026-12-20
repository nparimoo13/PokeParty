import type { AbilityRecord, ItemRecord, MoveRecord, PokemonRecord } from "./data-types";

/**
 * "Fame" is a 0..1 prior for how likely an average player is to say an answer
 * (1 = everyone says it). It's the fallback when there's no usage history yet.
 */

const GEN_FAME = [0, 0.7, 0.5, 0.45, 0.4, 0.33, 0.3, 0.3, 0.28, 0.28];

/** Pokémon that are household names regardless of generation. */
const ICONIC = new Set([
  "pikachu", "eevee", "mewtwo", "mew", "charizard", "gengar", "snorlax", "lucario", "greninja",
  "jigglypuff", "psyduck", "magikarp", "gyarados", "dragonite", "meowth", "togepi", "lapras",
  "ditto", "rayquaza", "arceus", "garchomp", "mimikyu", "sylveon", "umbreon", "blaziken",
  "bulbasaur", "squirtle", "charmander", "pichu", "raichu", "onix", "machamp", "alakazam",
]);

export function pokemonFame(p: PokemonRecord, starterLine: Set<string>): number {
  let f = GEN_FAME[p.gen] ?? 0.25;
  if (starterLine.has(p.slug)) f += 0.3;
  if (p.legendary || p.mythical) f += 0.15;
  if (ICONIC.has(p.slug)) f += 0.35;
  if (p.evolvesInto.length === 0 && p.evolvesFrom) f += 0.05;
  if (p.baby) f -= 0.05;
  return clamp01(f);
}

const COMMON_MOVES = new Set([
  "tackle", "thunderbolt", "flamethrower", "surf", "hydro-pump", "earthquake", "psychic",
  "hyper-beam", "ice-beam", "thunder", "fire-blast", "solar-beam", "quick-attack", "scratch",
  "ember", "water-gun", "vine-whip", "thunder-shock", "growl", "tail-whip", "bite", "fly",
  "dragon-rage", "outrage", "shadow-ball", "close-combat", "u-turn", "protect", "swords-dance",
]);

export function moveFame(m: MoveRecord): number {
  let f = (GEN_FAME[m.gen] ?? 0.25) * 0.8;
  if (m.machine) f += 0.15;
  if (m.power && m.power >= 90) f += 0.05;
  if (COMMON_MOVES.has(m.slug)) f += 0.4;
  return clamp01(f);
}

export function abilityFame(a: AbilityRecord, holders: number): number {
  return clamp01((GEN_FAME[a.gen] ?? 0.25) * 0.5 + Math.min(holders, 40) / 60);
}

const COMMON_ITEMS = new Set([
  "poke-ball", "great-ball", "ultra-ball", "master-ball", "fire-stone", "water-stone",
  "thunder-stone", "leaf-stone", "moon-stone", "oran-berry", "sitrus-berry", "leftovers",
  "choice-scarf", "choice-band", "potion", "rare-candy", "everstone",
]);

export function itemFame(i: ItemRecord, indexInGroup: number, groupSize: number): number {
  // PokéAPI item ids roughly follow introduction order, so earlier = more familiar.
  let f = 0.6 - (0.45 * indexInGroup) / Math.max(1, groupSize - 1);
  if (COMMON_ITEMS.has(i.slug)) f += 0.4;
  return clamp01(f);
}

const REGION_FAME: Record<string, number> = {
  kanto: 0.85, johto: 0.65, hoenn: 0.6, sinnoh: 0.6, unova: 0.5, kalos: 0.5,
  alola: 0.5, galar: 0.5, hisui: 0.45, paldea: 0.5,
};

export function loreFame(core: boolean, regions: string[]): number {
  if (!core) return 0.1;
  const best = Math.max(0.5, ...regions.map((r) => REGION_FAME[r] ?? 0.45));
  return clamp01(best);
}

function clamp01(n: number) {
  return Math.max(0.01, Math.min(1, n));
}

// ---------------------------------------------------------------------------
// Per-prompt rarity: how unusual is this answer *among the valid answers*?

export type UsageLookup = (entityId: string) => number;

export type RarityTier = "common" | "uncommon" | "rare" | "ultra";

/**
 * Rank-based rarity in [0, 1] within a prompt's answer pool. Starts from fame and
 * shifts toward historical usage as more answers to similar prompts get recorded.
 */
export function rarityInPool(
  entityId: string,
  pool: { id: string; fame: number }[],
  usage?: UsageLookup,
): number {
  if (pool.length <= 1) return 0;
  const uses = usage ? pool.map((e) => usage(e.id)) : pool.map(() => 0);
  const totalUses = uses.reduce((a, b) => a + b, 0);
  const maxUses = Math.max(1, ...uses);
  const weight = Math.min(1, totalUses / 50);

  const score = (i: number) => {
    const fame = pool[i].fame;
    const popularity = uses[i] / maxUses;
    return (1 - weight) * fame + weight * popularity;
  };
  const idx = pool.findIndex((e) => e.id === entityId);
  if (idx < 0) return 0;
  const mine = score(idx);
  let morePopular = 0;
  for (let i = 0; i < pool.length; i++) if (score(i) > mine) morePopular++;
  return morePopular / (pool.length - 1);
}

export function rarityPoints(rarity: number): number {
  return 100 + Math.round(rarity * 200);
}

export function rarityTier(rarity: number): RarityTier {
  if (rarity >= 0.9) return "ultra";
  if (rarity >= 0.65) return "rare";
  if (rarity >= 0.35) return "uncommon";
  return "common";
}
