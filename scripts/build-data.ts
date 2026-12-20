/**
 * Build-time PokéAPI snapshot → compact JSON in /data.
 *
 * Uses the PokéAPI GraphQL endpoint so the whole dataset comes down in a few dozen
 * paged queries instead of thousands of REST calls. Every response is cached in
 * `.cache/pokeapi` and requests are throttled, per PokéAPI's fair-use policy.
 *
 *   npm run build:data          (runs this + build-lore.ts)
 *   npx tsx scripts/build-data.ts
 */
import type {
  AbilityRecord,
  EvoMethod,
  GenerationRecord,
  ItemGroup,
  ItemRecord,
  MetaFile,
  MoveRecord,
  PokemonForm,
  PokemonRecord,
  RegionalTag,
  StatKey,
} from "../src/engine/data-types";
import { cachedJson, writeJson } from "./lib/fetch-cache";

const ENDPOINT = "https://graphql.pokeapi.co/v1beta2";
const EN = 9;
const PAGE = 200;

async function gql<T>(query: string): Promise<T> {
  const res = await cachedJson<{ data?: T; errors?: { message: string }[] }>(ENDPOINT, {
    namespace: "pokeapi",
    minIntervalMs: 400,
    init: {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query }),
    },
  });
  if (res.errors?.length || !res.data) {
    throw new Error(`GraphQL error: ${res.errors?.map((e) => e.message).join("; ")}`);
  }
  return res.data;
}

async function paged<T>(table: string, fields: string, where = ""): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const whereArg = where ? `, where: ${where}` : "";
    const data = await gql<Record<string, T[]>>(
      `{ ${table}(limit: ${PAGE}, offset: ${offset}, order_by: {id: asc}${whereArg}) { ${fields} } }`,
    );
    const rows = data[table];
    out.push(...rows);
    process.stdout.write(`\r  ${table}: ${out.length}`);
    if (rows.length < PAGE) break;
  }
  process.stdout.write("\n");
  return out;
}

const enName = (rows: { name: string }[] | undefined, fallback: string) =>
  rows?.[0]?.name?.trim() || titleCase(fallback);

function titleCase(slug: string) {
  return slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

const STAT_MAP: Record<string, StatKey> = {
  hp: "hp",
  attack: "atk",
  defense: "def",
  "special-attack": "spa",
  "special-defense": "spd",
  speed: "spe",
};

const REGIONAL: Record<string, RegionalTag> = {
  alola: "alola",
  galar: "galar",
  hisui: "hisui",
  paldea: "paldea",
};

/** "alola", "galar-standard", "paldea-aqua-breed" → region; cosmetic forms like "alola-cap" → null. */
function regionalTag(formName: string): RegionalTag | null {
  const [head, ...rest] = formName.split("-");
  const tail = rest.join("-");
  if (tail && tail !== "standard" && !tail.endsWith("-breed")) return null;
  return REGIONAL[head] ?? null;
}

// ---------------------------------------------------------------------------

type SpeciesRow = {
  id: number;
  name: string;
  generation_id: number;
  is_legendary: boolean;
  is_mythical: boolean;
  is_baby: boolean;
  evolves_from_species_id: number | null;
  capture_rate: number;
  pokemoncolor: { name: string } | null;
  pokemonhabitat: { name: string } | null;
  pokemonshape: { name: string } | null;
  pokemonegggroups: { egggroup: { name: string } }[];
  pokemonspeciesnames: { name: string }[];
};

type PokemonRow = {
  id: number;
  name: string;
  is_default: boolean;
  pokemon_species_id: number;
  height: number;
  weight: number;
  pokemontypes: { slot: number; type: { name: string } }[];
  pokemonstats: { base_stat: number; stat: { name: string } }[];
  pokemonabilities: { is_hidden: boolean; slot: number; ability: { name: string } }[];
  pokemonforms: {
    form_name: string;
    is_mega: boolean;
    is_battle_only: boolean;
    pokemonformnames: { pokemon_name: string | null }[];
  }[];
};

type EvoRow = {
  id: number;
  evolved_species_id: number;
  evolutiontrigger: { name: string } | null;
  item: { name: string } | null;
  ItemByHeldItemId: { name: string } | null;
  move: { name: string } | null;
  type: { name: string } | null;
  location: { name: string } | null;
  PokemonspecyByTradeSpeciesId: { name: string } | null;
  min_level: number | null;
  min_happiness: number | null;
  min_affection: number | null;
  time_of_day: string | null;
};

type MoveRow = {
  id: number;
  name: string;
  power: number | null;
  accuracy: number | null;
  pp: number | null;
  priority: number;
  generation_id: number;
  type: { name: string } | null;
  movedamageclass: { name: string } | null;
  movenames: { name: string }[];
  machines_aggregate: { aggregate: { count: number } };
};

type AbilityRow = {
  id: number;
  name: string;
  generation_id: number;
  is_main_series: boolean;
  abilitynames: { name: string }[];
};

type ItemRow = {
  id: number;
  name: string;
  itemcategory: { name: string } | null;
  itemnames: { name: string }[];
};

const ITEM_GROUPS: Record<string, ItemGroup> = {
  "standard-balls": "pokeball",
  "special-balls": "pokeball",
  "apricorn-balls": "pokeball",
  evolution: "evolution",
  "held-items": "held",
  choice: "held",
  "type-enhancement": "held",
  "bad-held-items": "held",
  "in-a-pinch": "berry",
  "picky-healing": "berry",
  "type-protection": "berry",
  "baking-only": "berry",
  "effort-drop": "berry",
  other: "berry",
  "mega-stones": "mega-stone",
  plates: "plate",
  "z-crystals": "z-crystal",
  healing: "medicine",
  "status-cures": "medicine",
  revival: "medicine",
  "pp-recovery": "medicine",
  vitamins: "vitamin",
  "dex-completion": "fossil",
  "nature-mints": "mint",
};

// ---------------------------------------------------------------------------

async function main() {
  console.log("PokéAPI → /data (GraphQL, cached in .cache/pokeapi)");

  const species = await paged<SpeciesRow>(
    "pokemonspecies",
    `id name generation_id is_legendary is_mythical is_baby evolves_from_species_id capture_rate
     pokemoncolor { name } pokemonhabitat { name } pokemonshape { name }
     pokemonegggroups { egggroup { name } }
     pokemonspeciesnames(where: {language_id: {_eq: ${EN}}}) { name }`,
  );

  const pokemon = await paged<PokemonRow>(
    "pokemon",
    `id name is_default pokemon_species_id height weight
     pokemontypes(order_by: {slot: asc}) { slot type { name } }
     pokemonstats { base_stat stat { name } }
     pokemonabilities(order_by: {slot: asc}) { is_hidden slot ability { name } }
     pokemonforms { form_name is_mega is_battle_only
       pokemonformnames(where: {language_id: {_eq: ${EN}}}) { pokemon_name } }`,
  );

  const evolutions = await paged<EvoRow>(
    "pokemonevolution",
    `id evolved_species_id evolutiontrigger { name } item { name } ItemByHeldItemId { name }
     move { name } type { name } location { name } PokemonspecyByTradeSpeciesId { name }
     min_level min_happiness min_affection time_of_day`,
  );

  const moves = await paged<MoveRow>(
    "move",
    `id name power accuracy pp priority generation_id type { name } movedamageclass { name }
     movenames(where: {language_id: {_eq: ${EN}}}) { name }
     machines_aggregate { aggregate { count } }`,
    "{id: {_lt: 10000}}",
  );

  const abilities = await paged<AbilityRow>(
    "ability",
    `id name generation_id is_main_series abilitynames(where: {language_id: {_eq: ${EN}}}) { name }`,
  );

  const items = await paged<ItemRow>(
    "item",
    `id name itemcategory { name } itemnames(where: {language_id: {_eq: ${EN}}}) { name }`,
  );

  const berries = await paged<{ id: number; item: { name: string } }>("berry", `id item { name }`);

  const meta = await gql<{
    generation: { id: number; region: { name: string; regionnames: { name: string }[] } }[];
    type: { id: number; name: string }[];
  }>(`{
    generation(order_by: {id: asc}) { id region { name regionnames(where: {language_id: {_eq: ${EN}}}) { name } } }
    type(order_by: {id: asc}, where: {id: {_lt: 19}}) { id name }
  }`);

  // --- Abilities ----------------------------------------------------------
  const abilityRecords: AbilityRecord[] = abilities
    .filter((a) => a.is_main_series)
    .map((a) => ({
      id: a.id,
      slug: a.name,
      name: enName(a.abilitynames, a.name),
      gen: a.generation_id,
    }));

  // --- Species + forms ----------------------------------------------------
  const bySpecies = new Map<number, PokemonRow[]>();
  for (const p of pokemon) {
    const list = bySpecies.get(p.pokemon_species_id) ?? [];
    list.push(p);
    bySpecies.set(p.pokemon_species_id, list);
  }

  const evolvesInto = new Map<number, number[]>();
  for (const s of species) {
    if (s.evolves_from_species_id) {
      const list = evolvesInto.get(s.evolves_from_species_id) ?? [];
      list.push(s.id);
      evolvesInto.set(s.evolves_from_species_id, list);
    }
  }

  const evoBySpecies = new Map<number, EvoMethod[]>();
  for (const e of evolutions) {
    const m: EvoMethod = { trigger: e.evolutiontrigger?.name ?? "unknown" };
    if (e.item) m.item = e.item.name;
    if (e.ItemByHeldItemId) m.heldItem = e.ItemByHeldItemId.name;
    if (e.min_level != null) m.minLevel = e.min_level;
    if (e.min_happiness != null) m.minHappiness = e.min_happiness;
    if (e.min_affection != null) m.minAffection = e.min_affection;
    if (e.time_of_day) m.timeOfDay = e.time_of_day;
    if (e.move) m.knownMove = e.move.name;
    if (e.type) m.knownMoveType = e.type.name;
    if (e.location) m.location = e.location.name;
    if (e.PokemonspecyByTradeSpeciesId) m.tradeSpecies = e.PokemonspecyByTradeSpeciesId.name;
    const list = evoBySpecies.get(e.evolved_species_id) ?? [];
    const key = JSON.stringify(m);
    if (!list.some((x) => JSON.stringify(x) === key)) list.push(m);
    evoBySpecies.set(e.evolved_species_id, list);
  }

  const splitAbilities = (p: PokemonRow) => ({
    abilities: p.pokemonabilities.filter((a) => !a.is_hidden).map((a) => a.ability.name),
    hiddenAbilities: p.pokemonabilities.filter((a) => a.is_hidden).map((a) => a.ability.name),
  });

  const pokemonRecords: PokemonRecord[] = [];
  for (const s of species) {
    const variants = bySpecies.get(s.id) ?? [];
    const def = variants.find((v) => v.is_default) ?? variants[0];
    if (!def) {
      console.warn(`  species ${s.name} has no pokemon rows, skipping`);
      continue;
    }
    const stats = Object.fromEntries(
      def.pokemonstats.map((st) => [STAT_MAP[st.stat.name], st.base_stat]),
    ) as Record<StatKey, number>;
    const name = enName(s.pokemonspeciesnames, s.name);

    const forms: PokemonForm[] = [];
    for (const v of variants) {
      if (v.is_default) continue;
      const form = v.pokemonforms[0];
      if (!form || form.is_mega || form.is_battle_only) continue;
      const region = regionalTag(form.form_name);
      if (!region) continue;
      forms.push({
        pokemonId: v.id,
        slug: v.name,
        name: form.pokemonformnames[0]?.pokemon_name?.trim() || `${titleCase(region)} ${name}`,
        region,
        types: v.pokemontypes.map((t) => t.type.name),
        ...splitAbilities(v),
      });
    }

    pokemonRecords.push({
      id: s.id,
      slug: s.name,
      name,
      gen: s.generation_id,
      types: def.pokemontypes.map((t) => t.type.name),
      stats,
      bst: Object.values(stats).reduce((a, b) => a + b, 0),
      ...splitAbilities(def),
      heightDm: def.height,
      weightHg: def.weight,
      color: s.pokemoncolor?.name ?? "unknown",
      habitat: s.pokemonhabitat?.name ?? null,
      shape: s.pokemonshape?.name ?? null,
      eggGroups: s.pokemonegggroups.map((e) => e.egggroup.name),
      captureRate: s.capture_rate,
      legendary: s.is_legendary,
      mythical: s.is_mythical,
      baby: s.is_baby,
      evolvesFrom: s.evolves_from_species_id,
      evolvesInto: evolvesInto.get(s.id) ?? [],
      evolution: s.evolves_from_species_id ? (evoBySpecies.get(s.id) ?? []) : [],
      forms,
    });
  }

  // --- Moves --------------------------------------------------------------
  const moveRecords: MoveRecord[] = moves
    .filter((m) => m.type && m.type.name !== "shadow")
    // Z-Moves have 1 PP; Max/G-Max moves are Dynamax-only.
    .filter((m) => m.pp !== 1 && !/^(g-)?max-/.test(m.name))
    .map((m) => ({
      id: m.id,
      slug: m.name,
      name: enName(m.movenames, m.name),
      type: m.type!.name,
      damageClass: (m.movedamageclass?.name ?? "status") as MoveRecord["damageClass"],
      power: m.power,
      accuracy: m.accuracy,
      pp: m.pp,
      priority: m.priority,
      gen: m.generation_id,
      machine: m.machines_aggregate.aggregate.count > 0,
    }));

  // --- Items --------------------------------------------------------------
  const berrySlugs = new Set(berries.map((b) => b.item.name));
  const itemRecords: ItemRecord[] = [];
  for (const it of items) {
    const category = it.itemcategory?.name ?? "unknown";
    let group: ItemGroup | undefined = ITEM_GROUPS[category];
    if (berrySlugs.has(it.name)) group = "berry";
    else if (group === "berry") group = undefined;
    if (!group) continue;
    if (group === "fossil" && !/-fossil$|^old-amber$/.test(it.name)) continue;
    if (!it.itemnames.length) continue;
    itemRecords.push({ id: it.id, slug: it.name, name: enName(it.itemnames, it.name), category, group });
  }

  // --- Meta ---------------------------------------------------------------
  const generations: GenerationRecord[] = meta.generation.map((g) => ({
    id: g.id,
    region: g.region.name,
    regionName: enName(g.region.regionnames, g.region.name),
  }));
  const metaFile: MetaFile = {
    builtAt: new Date().toISOString(),
    source: "PokéAPI (https://pokeapi.co) via GraphQL v1beta2",
    types: meta.type.map((t) => t.name).filter((t) => t !== "unknown"),
    generations,
  };

  writeJson("data/pokemon.json", pokemonRecords);
  writeJson("data/moves.json", moveRecords);
  writeJson("data/abilities.json", abilityRecords);
  writeJson("data/items.json", itemRecords);
  writeJson("data/meta.json", metaFile);

  const regional = pokemonRecords.reduce((n, p) => n + p.forms.length, 0);
  console.log(
    `Done: ${pokemonRecords.length} species (+${regional} regional forms), ${moveRecords.length} moves, ` +
      `${abilityRecords.length} abilities, ${itemRecords.length} items.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
