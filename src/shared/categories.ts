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
