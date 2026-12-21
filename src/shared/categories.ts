/** Prompt categories the host can toggle. Shared by the lobby UI and the server. */
export const CATEGORIES = [
  { id: "stats", label: "Base stats", example: "Base Sp. Atk of 120 or higher" },
  { id: "types", label: "Types", example: "A Fire-type from Gen 3" },
  { id: "abilities", label: "Abilities", example: "Can have the Ability Levitate" },
  { id: "moves", label: "Moves", example: "A Dragon-type move" },
  { id: "evolution", label: "Evolution", example: "Evolves by trade" },
  { id: "generations", label: "Generations & names", example: "Introduced in Gen 5" },
  { id: "groups", label: "Legendaries & groups", example: "An Ultra Beast" },
  { id: "pokedex", label: "Pokédex trivia", example: "Weighs 300 kg or more" },
  { id: "characters", label: "Characters", example: "A Gym Leader from Kanto" },
  { id: "items", label: "Items & Poké Balls", example: "A type of Poké Ball" },
  { id: "places", label: "Towns & regions", example: "A town in Sinnoh" },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]["id"];

export const ALL_CATEGORY_IDS: CategoryId[] = CATEGORIES.map((c) => c.id);

/**
 * How hard a prompt is allowed to get. Easy and Party share the same categories; the difference is
 * which templates can appear. Pokédex Complete unlocks stats-thresholds, priority, catch rate, and
 * other Smogon-style questions.
 */
export const DIFFICULTIES = [
  {
    id: "easy",
    label: "Easy",
    blurb: "Famous Pokémon, types, starters, Gym Leaders, and the questions everyone knows.",
  },
  {
    id: "party",
    label: "Party",
    blurb: "Types, starters, Kanto gyms, evolutions, and well-known Pokémon. The default night in.",
  },
  {
    id: "hard",
    label: "Pokédex Complete",
    blurb: "Smogon-style trivia: stat thresholds, priority, catch rates, letter abilities, and the deep cuts.",
  },
] as const;

export type DifficultyId = (typeof DIFFICULTIES)[number]["id"];
export const DIFFICULTY_IDS: DifficultyId[] = DIFFICULTIES.map((d) => d.id);
export const isDifficultyId = (v: unknown): v is DifficultyId =>
  typeof v === "string" && (DIFFICULTY_IDS as string[]).includes(v);

export const DIFFICULTY_RANK: Record<DifficultyId, number> = { easy: 0, party: 1, hard: 2 };

/** Categories a fresh room on this difficulty starts with. Hosts can still toggle them. */
export const DIFFICULTY_CATEGORIES: Record<DifficultyId, CategoryId[]> = {
  easy: ["types", "moves", "evolution", "generations", "groups", "characters", "items", "places"],
  party: ["types", "moves", "evolution", "generations", "groups", "characters", "items", "places"],
  hard: [...ALL_CATEGORY_IDS],
};

export const MIN_GEN = 1;
export const MAX_GEN = 9;

export type GenRange = { min: number; max: number };

export function isFullGenRange(g: GenRange) {
  return g.min <= MIN_GEN && g.max >= MAX_GEN;
}

export function genRangeLabel(g: GenRange): string | null {
  if (isFullGenRange(g)) return null;
  return g.min === g.max ? `Gen ${g.min} only` : `Gen ${g.min}–${g.max} only`;
}

export const ALL_GENS: GenRange = { min: MIN_GEN, max: MAX_GEN };
export const KANTO_GENS: GenRange = { min: 1, max: 1 };

export function isKantoGens(g: GenRange) {
  return g.min === 1 && g.max === 1;
}

/** Compact label for the lobby row: All, Kanto, Gen 5, Gen 1–3. */
export function gensChipLabel(g: GenRange): string {
  if (isFullGenRange(g)) return "All";
  if (isKantoGens(g)) return "Kanto";
  if (g.min === g.max) return `Gen ${g.min}`;
  return `Gen ${g.min}–${g.max}`;
}

/**
 * Host taps a generation chip. Unselected gens expand the range to include them.
 * Endpoints shrink. A middle gen isolates to just that generation. The last remaining
 * gen cannot be turned off.
 */
export function toggleGenChip(range: GenRange, gen: number): GenRange {
  const g = Math.min(MAX_GEN, Math.max(MIN_GEN, Math.round(gen)));
  const min = Math.min(range.min, range.max);
  const max = Math.max(range.min, range.max);
  const on = g >= min && g <= max;
  if (!on) return { min: Math.min(min, g), max: Math.max(max, g) };
  if (min === max) return { min, max };
  if (g === min) return { min: min + 1, max };
  if (g === max) return { min, max: max - 1 };
  return { min: g, max: g };
}

const sameCats = (a: readonly CategoryId[], b: readonly CategoryId[]) =>
  a.length === b.length && a.every((c) => b.includes(c));

/**
 * One-tap lobby nights. Each preset is a bundle of difficulty, generation range, and categories.
 * Hosts can still open Customize for the raw toggles.
 */
export const HOST_PRESETS = [
  {
    id: "kantoNight",
    label: "Kanto Night",
    blurb: "Party prompts, Gen 1 only. Gyms, types, starters — the classic night in.",
    difficulty: "party" as DifficultyId,
    gens: { min: 1, max: 1 } satisfies GenRange,
    categories: [...DIFFICULTY_CATEGORIES.party] as CategoryId[],
  },
  {
    id: "kids",
    label: "Kids",
    blurb: "Gens 1–3 and the questions everyone knows. No stats, abilities, or Pokédex trivia.",
    difficulty: "easy" as DifficultyId,
    gens: { min: 1, max: 3 } satisfies GenRange,
    categories: [...DIFFICULTY_CATEGORIES.easy] as CategoryId[],
  },
  {
    id: "competitive",
    label: "Competitive",
    blurb: "Pokédex Complete: stats, abilities, moves, and the Smogon-style cuts. No gyms or towns.",
    difficulty: "hard" as DifficultyId,
    gens: { min: MIN_GEN, max: MAX_GEN } satisfies GenRange,
    categories: ["stats", "types", "abilities", "moves", "evolution", "generations", "groups", "pokedex"] as CategoryId[],
  },
  {
    id: "lore",
    label: "Lore only",
    blurb: "Gym Leaders, towns, items, and legendary groups — no battle trivia.",
    difficulty: "party" as DifficultyId,
    gens: { min: MIN_GEN, max: MAX_GEN } satisfies GenRange,
    categories: ["generations", "groups", "characters", "items", "places"] as CategoryId[],
  },
  {
    id: "everything",
    label: "Everything",
    blurb: "All gens, every category, Pokédex Complete.",
    difficulty: "hard" as DifficultyId,
    gens: { min: MIN_GEN, max: MAX_GEN } satisfies GenRange,
    categories: [...ALL_CATEGORY_IDS] as CategoryId[],
  },
] as const;

export type HostPresetId = (typeof HOST_PRESETS)[number]["id"];

export function matchingHostPreset(s: { difficulty: DifficultyId; categories: readonly CategoryId[]; gens: GenRange }): HostPresetId | null {
  return HOST_PRESETS.find((p) => p.difficulty === s.difficulty && p.gens.min === s.gens.min && p.gens.max === s.gens.max && sameCats(p.categories, s.categories))?.id ?? null;
}
