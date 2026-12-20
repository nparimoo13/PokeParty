import { readFileSync } from "node:fs";
import path from "node:path";
import type {
  AbilityRecord,
  ItemRecord,
  LoreFile,
  MetaFile,
  MoveRecord,
  PokemonForm,
  PokemonGroupFile,
  PokemonRecord,
  RegionalTag,
} from "./data-types";
import { normalize } from "./normalize";
import { abilityFame, itemFame, loreFame, moveFame, pokemonFame } from "./rarity";

/** What kind of thing an answer is. Every prompt asks for exactly one domain. */
export type Domain = "pokemon" | "move" | "ability" | "item" | "character" | "team" | "place" | "region";

export type Entity = {
  /** Stable id, e.g. "pokemon:vulpix-alola", "move:surf", "character:brock". */
  id: string;
  domain: Domain;
  name: string;
  aliases: string[];
  /** 0..1 prior for how often players think of this answer. */
  fame: number;
  sprite: string | null;
  /** Regional forms point at their species entity; species list their forms. */
  formOf?: string;
  forms?: string[];
};

export const LORE_CHARACTER_FILES = [
  "professors",
  "gym-leaders",
  "elite-four",
  "champions",
  "villain-leaders",
  "frontier-brains",
] as const;
export type LoreCharacterFile = (typeof LORE_CHARACTER_FILES)[number];
export type LoreFileId = LoreCharacterFile | "villain-teams" | "towns" | "routes" | "regions";

/** One row of a lore list, resolved to the (possibly shared) entity it belongs to. */
export type LoreMember = { entityId: string; regions: string[]; core: boolean };

export const REGION_GEN: Record<string, number> = {
  kanto: 1, johto: 2, hoenn: 3, sinnoh: 4, unova: 5, kalos: 6, alola: 7, galar: 8, hisui: 8, paldea: 9,
};

const REGIONAL_ADJ: Record<RegionalTag, string> = {
  alola: "Alolan",
  galar: "Galarian",
  hisui: "Hisuian",
  paldea: "Paldean",
};

const LEGACY_MOVE_NAMES: Record<string, string[]> = {
  "vise-grip": ["Vice Grip"],
  "high-jump-kick": ["Hi Jump Kick"],
  "feint-attack": ["Faint Attack"],
};

const SPRITES = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites";
export const pokemonSprite = (pokemonId: number) => `${SPRITES}/pokemon/${pokemonId}.png`;
export const itemSprite = (slug: string) => `${SPRITES}/items/${slug}.png`;

export class Dataset {
  readonly entities = new Map<string, Entity>();
  readonly byDomain = new Map<Domain, Entity[]>();
  /** normalized alias → entity ids, per domain. One alias may map to several ids ("nidoran"). */
  readonly keyIndex = new Map<Domain, Map<string, string[]>>();
  readonly lore = new Map<LoreFileId, LoreMember[]>();
  readonly speciesBySlug = new Map<string, PokemonRecord>();
  readonly speciesById = new Map<number, PokemonRecord>();
  readonly formBySlug = new Map<string, { form: PokemonForm; species: PokemonRecord }>();
  readonly groups: Map<string, string[]>;

  constructor(
    readonly pokemon: PokemonRecord[],
    readonly moves: MoveRecord[],
    readonly abilities: AbilityRecord[],
    public items: ItemRecord[],
    readonly meta: MetaFile,
    loreFiles: LoreFile[],
    groupFile: PokemonGroupFile,
  ) {
    this.groups = new Map(groupFile.groups.map((g) => [g.id, g.species]));
    for (const p of pokemon) {
      this.speciesBySlug.set(p.slug, p);
      this.speciesById.set(p.id, p);
    }
    this.indexPokemon();
    this.indexMoves();
    this.indexAbilities();
    this.indexItems();
    for (const f of loreFiles) this.indexLore(f);
  }

  get(id: string): Entity | undefined {
    return this.entities.get(id);
  }

  domainKeys(domain: Domain): Map<string, string[]> {
    return this.keyIndex.get(domain) ?? new Map();
  }

  abilityName(slug: string) {
    return this.get(`ability:${slug}`)?.name ?? slug;
  }

  regionName(gen: number) {
    return this.meta.generations.find((g) => g.id === gen)?.regionName ?? `Gen ${gen}`;
  }

  // -------------------------------------------------------------------------

  private add(entity: Entity) {
    this.entities.set(entity.id, entity);
    const list = this.byDomain.get(entity.domain) ?? [];
    list.push(entity);
    this.byDomain.set(entity.domain, list);
    let index = this.keyIndex.get(entity.domain);
    if (!index) {
      index = new Map();
      this.keyIndex.set(entity.domain, index);
    }
    for (const alias of [entity.name, ...entity.aliases]) {
      const key = normalize(alias);
      if (!key) continue;
      const ids = index.get(key) ?? [];
      if (!ids.includes(entity.id)) ids.push(entity.id);
      index.set(key, ids);
    }
  }

  private addAliases(entity: Entity, aliases: string[]) {
    const index = this.keyIndex.get(entity.domain)!;
    for (const alias of aliases) {
      if (entity.aliases.includes(alias) || alias === entity.name) continue;
      entity.aliases.push(alias);
      const key = normalize(alias);
      const ids = index.get(key) ?? [];
      if (!ids.includes(entity.id)) ids.push(entity.id);
      index.set(key, ids);
    }
  }

  private indexPokemon() {
    const starterLine = new Set<string>();
    const walk = (p: PokemonRecord) => {
      starterLine.add(p.slug);
      for (const id of p.evolvesInto) {
        const next = this.speciesById.get(id);
        if (next) walk(next);
      }
    };
    for (const slug of this.groups.get("first-partner") ?? []) {
      const p = this.speciesBySlug.get(slug);
      if (p) walk(p);
    }

    for (const p of this.pokemon) {
      const aliases = [p.slug];
      if (p.slug === "nidoran-f") aliases.push("Nidoran", "Nidoran Female", "Female Nidoran");
      if (p.slug === "nidoran-m") aliases.push("Nidoran", "Nidoran Male", "Male Nidoran");
      const fame = pokemonFame(p, starterLine);
      const species: Entity = {
        id: `pokemon:${p.slug}`,
        domain: "pokemon",
        name: p.name,
        aliases,
        fame,
        sprite: pokemonSprite(p.id),
        forms: [],
      };
      this.add(species);

      for (const form of p.forms) {
        this.formBySlug.set(form.slug, { form, species: p });
        const adj = REGIONAL_ADJ[form.region];
        const region = form.region.charAt(0).toUpperCase() + form.region.slice(1);
        const formEntity: Entity = {
          id: `pokemon:${form.slug}`,
          domain: "pokemon",
          name: form.name,
          aliases: [form.slug, `${adj} ${p.name}`, `${region} ${p.name}`, `${p.name} ${region}`, `${p.name} ${adj}`],
          fame: fame * 0.8,
          sprite: pokemonSprite(form.pokemonId),
          formOf: species.id,
        };
        this.add(formEntity);
        species.forms!.push(formEntity.id);
      }
    }
  }

  private indexMoves() {
    for (const m of this.moves) {
      this.add({
        id: `move:${m.slug}`,
        domain: "move",
        name: m.name,
        aliases: [m.slug, ...(LEGACY_MOVE_NAMES[m.slug] ?? [])],
        fame: moveFame(m),
        sprite: null,
      });
    }
  }

  private indexAbilities() {
    const holders = new Map<string, number>();
    for (const p of this.pokemon) {
      for (const a of new Set([...p.abilities, ...p.hiddenAbilities])) holders.set(a, (holders.get(a) ?? 0) + 1);
    }
    for (const a of this.abilities) {
      this.add({
        id: `ability:${a.slug}`,
        domain: "ability",
        name: a.name,
        aliases: [a.slug],
        fame: abilityFame(a, holders.get(a.slug) ?? 0),
        sprite: null,
      });
    }
  }

  private indexItems() {
    // Legends: Arceus re-adds items under the same English name ("Poké Ball"); keep the original.
    const seen = new Set<string>();
    this.items = [...this.items]
      .sort((a, b) => a.id - b.id)
      .filter((it) => {
        const key = normalize(it.name);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    const byGroup = new Map<string, ItemRecord[]>();
    for (const it of this.items) byGroup.set(it.group, [...(byGroup.get(it.group) ?? []), it]);
    for (const list of byGroup.values()) {
      list.sort((a, b) => a.id - b.id);
      list.forEach((it, i) => {
        this.add({
          id: `item:${it.slug}`,
          domain: "item",
          name: it.name,
          // Berries can be named without the word: "Oran" means Oran Berry.
          aliases: it.group === "berry" && / berry$/i.test(it.name) ? [it.slug, it.name.replace(/ berry$/i, "")] : [it.slug],
          fame: itemFame(it, i, list.length),
          sprite: itemSprite(it.slug),
        });
      });
    }
  }

  private indexLore(file: LoreFile) {
    const id = file.id as LoreFileId;
    const domain: Domain =
      id === "villain-teams" ? "team" : id === "towns" || id === "routes" ? "place" : id === "regions" ? "region" : "character";
    const members: LoreMember[] = [];
    for (const entry of file.entries) {
      const fame = loreFame(entry.core, domain === "region" ? [entry.name.toLowerCase()] : entry.regions);
      // The same person shows up in several lists (Lance, Koga, Kukui): share one entity
      // so a "Champion or Elite Four" prompt can't be answered twice with the same person.
      const keys = [entry.name, ...entry.aliases].map(normalize);
      let entity = domain === "character" ? this.findByKeys(domain, keys) : undefined;
      if (!entity) {
        entity = {
          id: `${domain}:${normalize(entry.name)}`,
          domain,
          name: entry.name,
          aliases: [...entry.aliases],
          fame,
          sprite: null,
        };
        if (this.entities.has(entity.id)) entity = this.entities.get(entity.id)!;
        else this.add(entity);
      } else {
        entity.fame = Math.max(entity.fame, fame);
        this.addAliases(entity, [entry.name, ...entry.aliases]);
      }
      members.push({ entityId: entity.id, regions: entry.regions, core: entry.core });
    }
    this.lore.set(id, members);
  }

  private findByKeys(domain: Domain, keys: string[]): Entity | undefined {
    const index = this.keyIndex.get(domain);
    if (!index) return undefined;
    for (const k of keys) {
      const ids = index.get(k);
      if (ids?.length === 1) return this.entities.get(ids[0]);
    }
    return undefined;
  }
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

export function defaultDataDir() {
  return process.env.POKEPARTY_DATA_DIR ?? path.resolve(process.cwd(), "data");
}

const LORE_FILES: LoreFileId[] = [...LORE_CHARACTER_FILES, "villain-teams", "towns", "routes", "regions"];

export function loadDataset(dir = defaultDataDir()): Dataset {
  const j = <T>(name: string) => readJson<T>(path.join(dir, name));
  return new Dataset(
    j<PokemonRecord[]>("pokemon.json"),
    j<MoveRecord[]>("moves.json"),
    j<AbilityRecord[]>("abilities.json"),
    j<ItemRecord[]>("items.json"),
    j<MetaFile>("meta.json"),
    LORE_FILES.map((id) => j<LoreFile>(`lore/${id}.json`)),
    j<PokemonGroupFile>("lore/pokemon-groups.json"),
  );
}

let cached: Dataset | null = null;

/** Process-wide dataset, loaded on first use (~50 ms). */
export function getDataset(): Dataset {
  cached ??= loadDataset();
  return cached;
}
