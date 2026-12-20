/** Shapes of the generated JSON in /data. Produced by scripts/build-*.ts, consumed by the engine. */

export type StatKey = "hp" | "atk" | "def" | "spa" | "spd" | "spe";
export type RegionalTag = "alola" | "galar" | "hisui" | "paldea";

export type PokemonForm = {
  pokemonId: number;
  slug: string;
  /** English display name, e.g. "Alolan Vulpix". */
  name: string;
  region: RegionalTag;
  types: string[];
  abilities: string[];
  hiddenAbilities: string[];
};

export type EvoMethod = {
  trigger: string;
  item?: string;
  heldItem?: string;
  minLevel?: number;
  minHappiness?: number;
  minAffection?: number;
  timeOfDay?: string;
  knownMove?: string;
  knownMoveType?: string;
  location?: string;
  tradeSpecies?: string;
};

export type PokemonRecord = {
  id: number;
  slug: string;
  name: string;
  gen: number;
  types: string[];
  stats: Record<StatKey, number>;
  bst: number;
  abilities: string[];
  hiddenAbilities: string[];
  heightDm: number;
  weightHg: number;
  color: string;
  habitat: string | null;
  shape: string | null;
  eggGroups: string[];
  captureRate: number;
  legendary: boolean;
  mythical: boolean;
  baby: boolean;
  evolvesFrom: number | null;
  evolvesInto: number[];
  /** How this species evolves from `evolvesFrom` (may list several valid methods). */
  evolution: EvoMethod[];
  /** Regional variants only (megas, gmax, cosmetic forms are excluded). */
  forms: PokemonForm[];
};

export type MoveRecord = {
  id: number;
  slug: string;
  name: string;
  type: string;
  damageClass: "physical" | "special" | "status";
  power: number | null;
  accuracy: number | null;
  pp: number | null;
  priority: number;
  gen: number;
  /** Was ever available as a TM/HM/TR. */
  machine: boolean;
};

export type AbilityRecord = {
  id: number;
  slug: string;
  name: string;
  gen: number;
};

export type ItemGroup =
  | "pokeball"
  | "berry"
  | "evolution"
  | "held"
  | "mega-stone"
  | "plate"
  | "z-crystal"
  | "medicine"
  | "vitamin"
  | "fossil"
  | "mint";

export type ItemRecord = {
  id: number;
  slug: string;
  name: string;
  category: string;
  group: ItemGroup;
};

export type GenerationRecord = { id: number; region: string; regionName: string };

export type MetaFile = {
  builtAt: string;
  source: string;
  types: string[];
  generations: GenerationRecord[];
};

export type LoreEntry = {
  name: string;
  aliases: string[];
  /** Region slugs ("kanto", "johto", ...) for core-series characters/places. */
  regions: string[];
  /** Appears in the main-series games (curated); spin-off/anime-only entries are false. */
  core: boolean;
  /** Bulbapedia page title the entry came from. */
  page: string;
};

export type LoreFile = {
  id: string;
  label: string;
  sourceCategories: string[];
  attribution: string;
  entries: LoreEntry[];
};

export type PokemonGroupFile = {
  attribution: string;
  groups: { id: string; label: string; sourceCategory: string; species: string[] }[];
};
