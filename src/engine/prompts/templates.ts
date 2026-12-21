import { isFullGenRange, type DifficultyId } from "../../shared/categories";
import type { StatKey } from "../data-types";
import { REGION_GEN, type LoreFileId } from "../dataset";
import { normalize } from "../normalize";
import {
  EGG_GROUP_LABEL,
  STAT_KEYS,
  STAT_LABEL,
  aType,
  cap,
  evolvesVia,
  gensInRange,
  inGens,
  keysWithCount,
  loreMembers,
  loreRegions,
  monViews,
  pick,
  randInt,
  sortedAsc,
  sortedDesc,
  speciesId,
  speciesInRange,
  thresholdAtRank,
  typeLabel,
} from "./helpers";
import { EXTRA_TEMPLATES } from "./templates-extra";
import { defineTemplate, type PromptContext, type PromptTemplate } from "./types";

const genLabel = (ctx: PromptContext, gen: number) => `Gen ${gen} (${ctx.ds.regionName(gen)})`;
const regionLabel = (r: string) => cap(r);
const typesInData = (ctx: PromptContext) => ctx.ds.meta.types;

// ---------------------------------------------------------------------------
// Base stats

const statHigh = defineTemplate<{ stat: StatKey; n: number }>({
  id: "stat-high",
  category: "stats",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ stat, n }) => `Name a Pokémon with a base ${STAT_LABEL[stat]} of ${n} or higher`,
  generateParams: (ctx) => {
    const stat = pick(ctx.rng, STAT_KEYS)!;
    const values = sortedDesc(speciesInRange(ctx).map((p) => p.stats[stat]));
    const n = thresholdAtRank(values, randInt(ctx.rng, 15, 60), 5, "atLeast");
    return n ? { stat, n } : null;
  },
  validAnswers: ({ stat, n }, ctx) => speciesInRange(ctx).filter((p) => p.stats[stat] >= n).map(speciesId),
});

const statLow = defineTemplate<{ stat: StatKey; n: number }>({
  id: "stat-low",
  category: "stats",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ stat, n }) => `Name a Pokémon with a base ${STAT_LABEL[stat]} of ${n} or lower`,
  generateParams: (ctx) => {
    const stat = pick(ctx.rng, STAT_KEYS)!;
    const values = sortedAsc(speciesInRange(ctx).map((p) => p.stats[stat]));
    const n = thresholdAtRank(values, randInt(ctx.rng, 15, 50), 5, "atMost");
    return n ? { stat, n } : null;
  },
  validAnswers: ({ stat, n }, ctx) => speciesInRange(ctx).filter((p) => p.stats[stat] <= n).map(speciesId),
});

const bstHigh = defineTemplate<{ n: number }>({
  id: "bst-high",
  category: "stats",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ n }) => `Name a Pokémon with a base stat total of ${n} or higher`,
  generateParams: (ctx) => {
    const n = thresholdAtRank(sortedDesc(speciesInRange(ctx).map((p) => p.bst)), randInt(ctx.rng, 20, 70), 10, "atLeast");
    return n ? { n } : null;
  },
  validAnswers: ({ n }, ctx) => speciesInRange(ctx).filter((p) => p.bst >= n).map(speciesId),
});

const isFinalEvolution = (p: { evolvesFrom: number | null; evolvesInto: number[] }) =>
  p.evolvesFrom !== null && p.evolvesInto.length === 0;

const bstLowFinal = defineTemplate<{ n: number }>({
  id: "bst-low-final",
  category: "stats",
  domain: "pokemon",
  minAnswers: 8,
  text: ({ n }) => `Name a fully evolved Pokémon with a base stat total of ${n} or lower`,
  generateParams: (ctx) => {
    const values = sortedAsc(speciesInRange(ctx).filter(isFinalEvolution).map((p) => p.bst));
    const n = thresholdAtRank(values, randInt(ctx.rng, 10, 35), 10, "atMost");
    return n ? { n } : null;
  },
  validAnswers: ({ n }, ctx) =>
    speciesInRange(ctx).filter((p) => isFinalEvolution(p) && p.bst <= n).map(speciesId),
});

const statType = defineTemplate<{ stat: StatKey; type: string; n: number }>({
  id: "stat-type",
  category: "stats",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ stat, type, n }) => `Name ${aType(type)} Pokémon with a base ${STAT_LABEL[stat]} of ${n} or higher`,
  generateParams: (ctx) => {
    const stat = pick(ctx.rng, STAT_KEYS)!;
    const type = pick(ctx.rng, typesInData(ctx))!;
    const values = sortedDesc(speciesInRange(ctx).filter((p) => p.types.includes(type)).map((p) => p.stats[stat]));
    if (values.length < 12) return null;
    const n = thresholdAtRank(values, randInt(ctx.rng, 8, 20), 5, "atLeast");
    return n ? { stat, type, n } : null;
  },
  validAnswers: ({ stat, type, n }, ctx) =>
    speciesInRange(ctx).filter((p) => p.types.includes(type) && p.stats[stat] >= n).map(speciesId),
});

const bestStat = defineTemplate<{ stat: StatKey }>({
  id: "best-stat",
  category: "stats",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ stat }) => `Name a Pokémon whose single highest base stat is ${STAT_LABEL[stat]}`,
  generateParams: (ctx) => ({ stat: pick(ctx.rng, STAT_KEYS)! }),
  validAnswers: ({ stat }, ctx) =>
    speciesInRange(ctx)
      .filter((p) => STAT_KEYS.every((k) => k === stat || p.stats[stat] > p.stats[k]))
      .map(speciesId),
});

// ---------------------------------------------------------------------------
// Types

const singleType = defineTemplate<{ type: string }>({
  id: "type",
  category: "types",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ type }) => `Name ${aType(type)} Pokémon`,
  generateParams: (ctx) => ({ type: pick(ctx.rng, typesInData(ctx))! }),
  validAnswers: ({ type }, ctx) => monViews(ctx).filter((v) => v.types.includes(type)).map((v) => v.id),
});

const monoType = defineTemplate<{ type: string }>({
  id: "mono-type",
  category: "types",
  domain: "pokemon",
  minAnswers: 8,
  text: ({ type }) => `Name a pure ${typeLabel(type)}-type Pokémon (no second type)`,
  generateParams: (ctx) => ({ type: pick(ctx.rng, typesInData(ctx))! }),
  validAnswers: ({ type }, ctx) =>
    monViews(ctx).filter((v) => v.types.length === 1 && v.types[0] === type).map((v) => v.id),
});

const dualType = defineTemplate<{ a: string; b: string }>({
  id: "dual-type",
  category: "types",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ a, b }) => `Name a Pokémon that is both ${typeLabel(a)}- and ${typeLabel(b)}-type`,
  generateParams: (ctx) => {
    const pairs = keysWithCount(
      monViews(ctx).filter((v) => v.types.length === 2),
      (v) => [[...v.types].sort().join("/")],
      6,
    );
    const pair = pick(ctx.rng, pairs);
    if (!pair) return null;
    const [a, b] = pair.split("/");
    return { a, b };
  },
  validAnswers: ({ a, b }, ctx) =>
    monViews(ctx).filter((v) => v.types.includes(a) && v.types.includes(b)).map((v) => v.id),
});

const typeGen = defineTemplate<{ type: string; gen: number }>({
  id: "type-gen",
  category: "types",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ type, gen }, ctx) => `Name ${aType(type)} Pokémon introduced in ${genLabel(ctx, gen)}`,
  generateParams: (ctx) => {
    const gen = pick(ctx.rng, gensInRange(ctx));
    return gen ? { type: pick(ctx.rng, typesInData(ctx))!, gen } : null;
  },
  validAnswers: ({ type, gen }, ctx) =>
    monViews(ctx).filter((v) => v.gen === gen && v.types.includes(type)).map((v) => v.id),
});

// ---------------------------------------------------------------------------
// Abilities

const anyAbility = defineTemplate<{ ability: string }>({
  id: "ability",
  category: "abilities",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ ability }, ctx) => `Name a Pokémon that can have the Ability ${ctx.ds.abilityName(ability)}`,
  generateParams: (ctx) => {
    const ability = pick(ctx.rng, keysWithCount(monViews(ctx), (v) => [...v.abilities, ...v.hiddenAbilities], 6, 90));
    return ability ? { ability } : null;
  },
  validAnswers: ({ ability }, ctx) =>
    monViews(ctx)
      .filter((v) => v.abilities.includes(ability) || v.hiddenAbilities.includes(ability))
      .map((v) => v.id),
});

const hiddenAbility = defineTemplate<{ ability: string }>({
  id: "hidden-ability",
  category: "abilities",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ ability }, ctx) => `Name a Pokémon with ${ctx.ds.abilityName(ability)} as its Hidden Ability`,
  generateParams: (ctx) => {
    const ability = pick(ctx.rng, keysWithCount(monViews(ctx), (v) => v.hiddenAbilities, 6, 90));
    return ability ? { ability } : null;
  },
  validAnswers: ({ ability }, ctx) => monViews(ctx).filter((v) => v.hiddenAbilities.includes(ability)).map((v) => v.id),
});

const abilityGen = defineTemplate<{ gen: number }>({
  id: "ability-gen",
  category: "abilities",
  domain: "ability",
  minAnswers: 8,
  text: ({ gen }, ctx) => `Name an Ability introduced in ${genLabel(ctx, gen)}`,
  generateParams: (ctx) => {
    const gen = pick(ctx.rng, gensInRange(ctx, 3));
    return gen ? { gen } : null;
  },
  validAnswers: ({ gen }, ctx) => ctx.ds.abilities.filter((a) => a.gen === gen).map((a) => `ability:${a.slug}`),
});

// ---------------------------------------------------------------------------
// Moves

const movesInRange = (ctx: PromptContext) => ctx.ds.moves.filter((m) => inGens(m.gen, ctx.gens));
const moveId = (m: { slug: string }) => `move:${m.slug}`;

const moveType = defineTemplate<{ type: string }>({
  id: "move-type",
  category: "moves",
  domain: "move",
  minAnswers: 10,
  text: ({ type }) => `Name ${aType(type)} move`,
  generateParams: (ctx) => ({ type: pick(ctx.rng, typesInData(ctx))! }),
  validAnswers: ({ type }, ctx) => movesInRange(ctx).filter((m) => m.type === type).map(moveId),
});

const moveTypeClass = defineTemplate<{ type: string; cls: "physical" | "special" | "status" }>({
  id: "move-type-class",
  category: "moves",
  domain: "move",
  minAnswers: 6,
  text: ({ type, cls }) =>
    cls === "status" ? `Name ${aType(type)} status move` : `Name a ${cls} ${typeLabel(type)}-type move`,
  generateParams: (ctx) => {
    const key = pick(ctx.rng, keysWithCount(movesInRange(ctx), (m) => [`${m.type}/${m.damageClass}`], 6));
    if (!key) return null;
    const [type, cls] = key.split("/") as [string, "physical" | "special" | "status"];
    return { type, cls };
  },
  validAnswers: ({ type, cls }, ctx) =>
    movesInRange(ctx).filter((m) => m.type === type && m.damageClass === cls).map(moveId),
});

const movePower = defineTemplate<{ n: number }>({
  id: "move-power",
  category: "moves",
  domain: "move",
  minAnswers: 10,
  text: ({ n }) => `Name a move with ${n} or more base power`,
  generateParams: (ctx) => {
    const values = sortedDesc(movesInRange(ctx).flatMap((m) => (m.power ? [m.power] : [])));
    const n = thresholdAtRank(values, randInt(ctx.rng, 20, 60), 10, "atLeast");
    return n ? { n } : null;
  },
  validAnswers: ({ n }, ctx) => movesInRange(ctx).filter((m) => (m.power ?? 0) >= n).map(moveId),
});

const movePriority = defineTemplate<Record<string, never>>({
  id: "move-priority",
  category: "moves",
  domain: "move",
  minAnswers: 8,
  text: () => "Name a move with increased priority (it goes before normal moves)",
  generateParams: () => ({}),
  validAnswers: (_, ctx) => movesInRange(ctx).filter((m) => m.priority > 0).map(moveId),
});

const moveGen = defineTemplate<{ gen: number }>({
  id: "move-gen",
  category: "moves",
  domain: "move",
  minAnswers: 10,
  text: ({ gen }, ctx) => `Name a move introduced in ${genLabel(ctx, gen)}`,
  generateParams: (ctx) => {
    const gen = pick(ctx.rng, gensInRange(ctx));
    return gen ? { gen } : null;
  },
  validAnswers: ({ gen }, ctx) => movesInRange(ctx).filter((m) => m.gen === gen).map(moveId),
});

const moveNeverMiss = defineTemplate<Record<string, never>>({
  id: "move-never-miss",
  category: "moves",
  domain: "move",
  minAnswers: 8,
  text: () => "Name a damaging move that never misses (it skips the accuracy check)",
  generateParams: () => ({}),
  validAnswers: (_, ctx) =>
    movesInRange(ctx).filter((m) => m.damageClass !== "status" && m.accuracy === null).map(moveId),
});

// ---------------------------------------------------------------------------
// Evolution (the answer is the Pokémon that *does* the evolving)

const STONES = new Set([
  "fire-stone", "water-stone", "thunder-stone", "leaf-stone", "moon-stone",
  "sun-stone", "shiny-stone", "dusk-stone", "dawn-stone", "ice-stone",
]);

const simpleEvo = (id: string, minAnswers: number, text: string, pred: Parameters<typeof evolvesVia>[1]) =>
  defineTemplate<Record<string, never>>({
    id,
    category: "evolution",
    domain: "pokemon",
    minAnswers,
    text: () => text,
    generateParams: () => ({}),
    validAnswers: (_, ctx) => evolvesVia(ctx, pred),
  });

const evoTrade = simpleEvo("evo-trade", 6, "Name a Pokémon that evolves when traded", (m) => m.trigger === "trade");
const evoStone = simpleEvo(
  "evo-stone",
  8,
  "Name a Pokémon that evolves using an evolution stone",
  (m) => m.trigger === "use-item" && !!m.item && STONES.has(m.item),
);
const evoFriendship = simpleEvo(
  "evo-friendship",
  6,
  "Name a Pokémon that evolves through high friendship (or affection)",
  (m) => m.minHappiness != null || m.minAffection != null,
);
const evoHeldItem = simpleEvo(
  "evo-held-item",
  6,
  "Name a Pokémon that evolves while holding an item",
  (m) => !!m.heldItem,
);

const evoLevel = defineTemplate<{ n: number }>({
  id: "evo-level",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 8,
  text: ({ n }) => `Name a Pokémon that evolves by leveling up at level ${n} or higher`,
  generateParams: (ctx) => {
    const levels = speciesInRange(ctx).flatMap((p) =>
      p.evolution.filter((m) => m.trigger === "level-up" && m.minLevel).map((m) => m.minLevel!),
    );
    const n = thresholdAtRank(sortedDesc(levels), randInt(ctx.rng, 12, 40), 5, "atLeast");
    return n ? { n } : null;
  },
  validAnswers: ({ n }, ctx) => evolvesVia(ctx, (m) => m.trigger === "level-up" && (m.minLevel ?? 0) >= n),
});

const evoStandalone = defineTemplate<Record<string, never>>({
  id: "evo-standalone",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 10,
  text: () => "Name a non-Legendary, non-Mythical Pokémon that doesn't evolve at all",
  generateParams: () => ({}),
  validAnswers: (_, ctx) =>
    speciesInRange(ctx)
      .filter((p) => !p.evolvesFrom && !p.evolvesInto.length && !p.legendary && !p.mythical)
      .map(speciesId),
});

const evoThreeStage = defineTemplate<Record<string, never>>({
  id: "evo-three-stage",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 10,
  text: () => "Name the final stage of a three-stage evolution line",
  generateParams: () => ({}),
  validAnswers: (_, ctx) =>
    speciesInRange(ctx)
      .filter((p) => {
        const mid = p.evolvesFrom ? ctx.ds.speciesById.get(p.evolvesFrom) : undefined;
        return !!mid?.evolvesFrom;
      })
      .map(speciesId),
});

const evoBaby = defineTemplate<Record<string, never>>({
  id: "evo-baby",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 6,
  text: () => "Name a Baby Pokémon",
  generateParams: () => ({}),
  validAnswers: (_, ctx) => speciesInRange(ctx).filter((p) => p.baby).map(speciesId),
});

const evoBranch = defineTemplate<Record<string, never>>({
  id: "evo-branch",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 6,
  text: () => "Name a Pokémon that can evolve into two or more different Pokémon",
  generateParams: () => ({}),
  validAnswers: (_, ctx) =>
    speciesInRange(ctx)
      .filter((p) => p.evolvesInto.filter((id) => inGens(ctx.ds.speciesById.get(id)?.gen ?? 0, ctx.gens)).length >= 2)
      .map(speciesId),
});

// ---------------------------------------------------------------------------
// Generations & names

const genDebut = defineTemplate<{ gen: number }>({
  id: "gen-debut",
  category: "generations",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ gen }, ctx) => `Name a Pokémon introduced in ${genLabel(ctx, gen)}`,
  generateParams: (ctx) => {
    if (ctx.gens.min === ctx.gens.max) return null;
    const gen = pick(ctx.rng, gensInRange(ctx));
    return gen ? { gen } : null;
  },
  validAnswers: ({ gen }, ctx) => ctx.ds.pokemon.filter((p) => p.gen === gen).map(speciesId),
});

const starter = defineTemplate<{ stage: "base" | "any" }>({
  id: "starter",
  category: "generations",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ stage }) =>
    stage === "base"
      ? "Name a first partner (starter) Pokémon — the one you pick, not an evolution"
      : "Name a first partner (starter) Pokémon or any of its evolutions",
  generateParams: (ctx) => ({ stage: ctx.rng() < 0.5 ? "base" : "any" }),
  validAnswers: ({ stage }, ctx) => {
    const out = new Set<string>();
    const walk = (slug: string) => {
      const p = ctx.ds.speciesBySlug.get(slug);
      if (!p || !inGens(p.gen, ctx.gens)) return;
      out.add(speciesId(p));
      if (stage === "any") for (const id of p.evolvesInto) walk(ctx.ds.speciesById.get(id)?.slug ?? "");
    };
    for (const slug of ctx.ds.groups.get("first-partner") ?? []) walk(slug);
    return out;
  },
});

const firstLetter = (name: string) => normalize(name).charAt(0).toUpperCase();

const nameLetter = defineTemplate<{ letter: string }>({
  id: "name-letter",
  category: "generations",
  domain: "pokemon",
  minAnswers: 8,
  text: ({ letter }) => `Name a Pokémon whose name starts with “${letter}”`,
  generateParams: (ctx) => {
    const letter = pick(ctx.rng, keysWithCount(speciesInRange(ctx), (p) => [firstLetter(p.name)], 8, 90));
    return letter ? { letter } : null;
  },
  validAnswers: ({ letter }, ctx) =>
    speciesInRange(ctx).filter((p) => firstLetter(p.name) === letter).map(speciesId),
});

const nameLetterGen = defineTemplate<{ letter: string; gen: number }>({
  id: "name-letter-gen",
  category: "generations",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ letter, gen }, ctx) => `Name a ${genLabel(ctx, gen)} Pokémon whose name starts with “${letter}”`,
  generateParams: (ctx) => {
    const gen = pick(ctx.rng, gensInRange(ctx));
    if (!gen) return null;
    const ofGen = ctx.ds.pokemon.filter((p) => p.gen === gen);
    const letter = pick(ctx.rng, keysWithCount(ofGen, (p) => [firstLetter(p.name)], 6));
    return letter ? { letter, gen } : null;
  },
  validAnswers: ({ letter, gen }, ctx) =>
    ctx.ds.pokemon.filter((p) => p.gen === gen && firstLetter(p.name) === letter).map(speciesId),
});

const nameShort = defineTemplate<{ n: number }>({
  id: "name-short",
  category: "generations",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ n }) => `Name a Pokémon whose name is ${n} letters or shorter`,
  generateParams: (ctx) => ({ n: ctx.rng() < 0.5 ? 4 : 5 }),
  validAnswers: ({ n }, ctx) =>
    speciesInRange(ctx).filter((p) => normalize(p.name).length <= n).map(speciesId),
});

// ---------------------------------------------------------------------------
// Legendaries & special groups

const groupTemplate = (id: string, group: string, text: string, minAnswers: number) =>
  defineTemplate<Record<string, never>>({
    id,
    category: "groups",
    domain: "pokemon",
    minAnswers,
    text: () => text,
    generateParams: () => ({}),
    validAnswers: (_, ctx) =>
      (ctx.ds.groups.get(group) ?? [])
        .map((slug) => ctx.ds.speciesBySlug.get(slug))
        .filter((p) => p && inGens(p.gen, ctx.gens))
        .map((p) => speciesId(p!)),
  });

const legendary = defineTemplate<Record<string, never>>({
  id: "legendary",
  category: "groups",
  domain: "pokemon",
  minAnswers: 8,
  text: () => "Name a Legendary Pokémon",
  generateParams: () => ({}),
  validAnswers: (_, ctx) => speciesInRange(ctx).filter((p) => p.legendary).map(speciesId),
});

const mythical = defineTemplate<Record<string, never>>({
  id: "mythical",
  category: "groups",
  domain: "pokemon",
  minAnswers: 6,
  text: () => "Name a Mythical Pokémon",
  generateParams: () => ({}),
  validAnswers: (_, ctx) => speciesInRange(ctx).filter((p) => p.mythical).map(speciesId),
});

const legendaryType = defineTemplate<{ type: string }>({
  id: "legendary-type",
  category: "groups",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ type }) => `Name a Legendary or Mythical Pokémon that is ${typeLabel(type)}-type`,
  generateParams: (ctx) => {
    const special = speciesInRange(ctx).filter((p) => p.legendary || p.mythical);
    const type = pick(ctx.rng, keysWithCount(special, (p) => p.types, 6));
    return type ? { type } : null;
  },
  validAnswers: ({ type }, ctx) =>
    speciesInRange(ctx)
      .filter((p) => (p.legendary || p.mythical) && p.types.includes(type))
      .map(speciesId),
});

const ultraBeast = groupTemplate("ultra-beast", "ultra-beast", "Name an Ultra Beast", 6);
const paradox = groupTemplate("paradox", "paradox", "Name a Paradox Pokémon", 6);
const fossil = groupTemplate("fossil", "fossil", "Name a Pokémon revived from a fossil", 6);

// ---------------------------------------------------------------------------
// Pokédex trivia


const color = defineTemplate<{ color: string }>({
  id: "color",
  category: "pokedex",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ color }) => `Name a Pokémon whose Pokédex color is ${cap(color)}`,
  generateParams: (ctx) => ({ color: pick(ctx.rng, keysWithCount(speciesInRange(ctx), (p) => [p.color], 10))! }),
  validAnswers: ({ color }, ctx) => speciesInRange(ctx).filter((p) => p.color === color).map(speciesId),
});

const eggGroup = defineTemplate<{ group: string }>({
  id: "egg-group",
  category: "pokedex",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ group }) => `Name a Pokémon in the ${EGG_GROUP_LABEL[group]} Egg Group`,
  generateParams: (ctx) => {
    const groups = keysWithCount(speciesInRange(ctx), (p) => p.eggGroups, 10).filter((g) => g in EGG_GROUP_LABEL);
    const group = pick(ctx.rng, groups);
    return group ? { group } : null;
  },
  validAnswers: ({ group }, ctx) => speciesInRange(ctx).filter((p) => p.eggGroups.includes(group)).map(speciesId),
});

const heavy = defineTemplate<{ kg: number }>({
  id: "heavy",
  category: "pokedex",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ kg }) => `Name a Pokémon that weighs ${kg} kg or more`,
  generateParams: (ctx) => {
    const hg = thresholdAtRank(sortedDesc(speciesInRange(ctx).map((p) => p.weightHg)), randInt(ctx.rng, 15, 50), 100, "atLeast");
    return hg ? { kg: hg / 10 } : null;
  },
  validAnswers: ({ kg }, ctx) => speciesInRange(ctx).filter((p) => p.weightHg >= kg * 10).map(speciesId),
});

const light = defineTemplate<{ kg: number }>({
  id: "light",
  category: "pokedex",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ kg }) => `Name a Pokémon that weighs ${kg.toFixed(1)} kg or less`,
  generateParams: (ctx) => {
    const hg = thresholdAtRank(sortedAsc(speciesInRange(ctx).map((p) => p.weightHg)), randInt(ctx.rng, 15, 50), 5, "atMost");
    return hg ? { kg: hg / 10 } : null;
  },
  validAnswers: ({ kg }, ctx) => speciesInRange(ctx).filter((p) => p.weightHg <= Math.round(kg * 10)).map(speciesId),
});

const tall = defineTemplate<{ m: number }>({
  id: "tall",
  category: "pokedex",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ m }) => `Name a Pokémon that is ${m.toFixed(1)} m tall or taller`,
  generateParams: (ctx) => {
    const dm = thresholdAtRank(sortedDesc(speciesInRange(ctx).map((p) => p.heightDm)), randInt(ctx.rng, 15, 50), 5, "atLeast");
    return dm ? { m: dm / 10 } : null;
  },
  validAnswers: ({ m }, ctx) => speciesInRange(ctx).filter((p) => p.heightDm >= Math.round(m * 10)).map(speciesId),
});

// ---------------------------------------------------------------------------
// Characters (Bulbapedia lore)

const loreTemplate = (id: string, file: LoreFileId, text: string, minAnswers: number, domain: "character" | "team" = "character") =>
  defineTemplate<Record<string, never>>({
    id,
    category: "characters",
    domain,
    minAnswers,
    text: () => text,
    generateParams: () => ({}),
    validAnswers: (_, ctx) => loreMembers(ctx, file),
  });

const professor = loreTemplate("professor", "professors", "Name a Pokémon Professor", 8);
const gymLeader = loreTemplate("gym-leader", "gym-leaders", "Name a Gym Leader", 8);
const eliteFour = loreTemplate("elite-four", "elite-four", "Name a member of an Elite Four", 8);
const champion = loreTemplate("champion", "champions", "Name a Pokémon League Champion", 8);
const villainLeader = loreTemplate("villain-leader", "villain-leaders", "Name the leader of a villainous team", 6);
const frontierBrain = loreTemplate("frontier-brain", "frontier-brains", "Name a Frontier Brain", 6);
const villainTeam = loreTemplate("villain-team", "villain-teams", "Name a villainous team", 6, "team");

const gymLeaderRegion = defineTemplate<{ region: string }>({
  id: "gym-leader-region",
  category: "characters",
  domain: "character",
  minAnswers: 7,
  text: ({ region }) => `Name a Gym Leader from ${regionLabel(region)}`,
  generateParams: (ctx) => {
    const region = pick(ctx.rng, loreRegions(ctx, "gym-leaders", 7));
    return region ? { region } : null;
  },
  validAnswers: ({ region }, ctx) => loreMembers(ctx, "gym-leaders", region),
});

const leagueRegion = defineTemplate<{ region: string }>({
  id: "league-region",
  category: "characters",
  domain: "character",
  minAnswers: 5,
  text: ({ region }) => `Name an Elite Four member, Champion, or Gym Leader from ${regionLabel(region)}`,
  generateParams: (ctx) => {
    const region = pick(ctx.rng, loreRegions(ctx, "elite-four", 4));
    return region ? { region } : null;
  },
  validAnswers: ({ region }, ctx) => [
    ...loreMembers(ctx, "elite-four", region),
    ...loreMembers(ctx, "champions", region),
    ...loreMembers(ctx, "gym-leaders", region),
  ],
});

// ---------------------------------------------------------------------------
// Items

const itemGroup = (id: string, group: string, text: string, minAnswers: number) =>
  defineTemplate<Record<string, never>>({
    id,
    category: "items",
    domain: "item",
    minAnswers,
    text: () => text,
    generateParams: () => ({}),
    validAnswers: (_, ctx) => ctx.ds.items.filter((i) => i.group === group).map((i) => `item:${i.slug}`),
  });

const pokeball = itemGroup("pokeball", "pokeball", "Name a type of Poké Ball", 8);
const berry = itemGroup("berry", "berry", "Name a Berry", 10);
const evolutionItem = itemGroup("evolution-item", "evolution", "Name an item used to evolve Pokémon", 8);
const heldItem = itemGroup("held-item", "held", "Name an item a Pokémon can hold in battle", 10);
const megaStone = itemGroup("mega-stone", "mega-stone", "Name a Mega Stone", 10);
const medicine = itemGroup("medicine", "medicine", "Name a healing or status-curing item", 8);

// ---------------------------------------------------------------------------
// Places

const town = defineTemplate<Record<string, never>>({
  id: "town",
  category: "places",
  domain: "place",
  minAnswers: 10,
  text: () => "Name a city or town from the Pokémon world",
  generateParams: () => ({}),
  validAnswers: (_, ctx) => loreMembers(ctx, "towns"),
});

const townRegion = defineTemplate<{ region: string }>({
  id: "town-region",
  category: "places",
  domain: "place",
  minAnswers: 6,
  text: ({ region }) => `Name a city or town in ${regionLabel(region)}`,
  generateParams: (ctx) => {
    const region = pick(ctx.rng, loreRegions(ctx, "towns", 6));
    return region ? { region } : null;
  },
  validAnswers: ({ region }, ctx) => loreMembers(ctx, "towns", region),
});

const region = defineTemplate<Record<string, never>>({
  id: "region",
  category: "places",
  domain: "region",
  minAnswers: 8,
  text: () => "Name a region or area of the Pokémon world",
  generateParams: () => ({}),
  validAnswers: (_, ctx) => {
    const full = isFullGenRange(ctx.gens);
    return (ctx.ds.lore.get("regions") ?? [])
      .filter((m) => {
        if (full) return true;
        const gen = REGION_GEN[ctx.ds.get(m.entityId)?.name.toLowerCase() ?? ""];
        return gen !== undefined && inGens(gen, ctx.gens);
      })
      .map((m) => m.entityId);
  },
});

// ---------------------------------------------------------------------------

/** Famous, party-night questions: types, starters, Gym Leaders, evolutions, legendaries. */
const EASY_IDS = new Set([
  "type",
  "starter",
  "gym-leader",
  "gym-leader-region",
  "legendary",
  "mythical",
  "mascot",
  "gen-debut",
  "evo-stone",
  "evo-trade",
  "evo-three-stage",
  "evo-first-of-three",
  "evo-two-stage",
  "evo-friendship",
  "pokeball",
  "berry",
  "medicine",
  "professor",
  "champion",
  "elite-four",
  "villain-team",
  "villain-leader",
  "town",
  "region",
  "name-letter",
  "move-type",
  "fossil",
]);

/**
 * Smogon-style / Pokédex-complete only. Stats thresholds, priority, catch rate, and letter
 * abilities live here, plus the other deep-cut trivia.
 */
const HARD_IDS = new Set([
  "stat-high",
  "stat-low",
  "bst-high",
  "bst-low-final",
  "stat-type",
  "best-stat",
  "stat-pair",
  "stat-exact",
  "stat-worst",
  "stat-type-low",
  "move-priority",
  "move-negative-priority",
  "catch-rate",
  "ability-letter",
  "hidden-ability",
  "type-hidden-ability",
  "single-ability",
  "ability-gen",
  "move-power",
  "move-exact-power",
  "move-type-power",
  "move-low-pp",
  "move-class-gen",
  "move-shaky",
  "move-machine-type",
  "move-letter",
  "quad-weak",
  "evo-location",
  "evo-move",
  "evo-time",
  "evo-specific-stone",
  "evo-level",
  "evo-level-low",
  "name-letter-gen",
  "name-ends",
  "name-contains",
  "habitat",
  "shape",
  "egg-group-pair",
  "color-type",
  "egg-group",
  "heavy",
  "light",
  "tall",
  "short",
  "frontier-brain",
  "plate",
  "z-crystal",
  "mint",
  "vitamin",
  "resist-berry",
  "bad-held-item",
  "type-boost-item",
  "town-letter",
  "pseudo-legendary",
]);

function withDifficulty<P>(t: PromptTemplate<P>): PromptTemplate<P> {
  const difficulty: DifficultyId = HARD_IDS.has(t.id) ? "hard" : EASY_IDS.has(t.id) ? "easy" : "party";
  return { ...t, difficulty };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const UNTAGGED: PromptTemplate<any>[] = [
  statHigh, statLow, bstHigh, bstLowFinal, statType, bestStat,
  singleType, monoType, dualType, typeGen,
  anyAbility, hiddenAbility, abilityGen,
  moveType, moveTypeClass, movePower, movePriority, moveGen, moveNeverMiss,
  evoTrade, evoStone, evoFriendship, evoHeldItem, evoLevel, evoStandalone, evoThreeStage, evoBaby, evoBranch,
  genDebut, starter, nameLetter, nameLetterGen, nameShort,
  legendary, mythical, legendaryType, ultraBeast, paradox, fossil,
  color, eggGroup, heavy, light, tall,
  professor, gymLeader, gymLeaderRegion, eliteFour, champion, leagueRegion, villainLeader, frontierBrain, villainTeam,
  pokeball, berry, evolutionItem, heldItem, megaStone, medicine,
  town, townRegion, region,
  ...EXTRA_TEMPLATES,
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TEMPLATES: PromptTemplate<any>[] = UNTAGGED.map(withDifficulty);

export const TEMPLATE_BY_ID = new Map(TEMPLATES.map((t) => [t.id, t]));
