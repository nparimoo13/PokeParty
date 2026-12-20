/**
 * A second batch of prompt templates, grouped by category the same way as templates.ts.
 * Every template here follows the same contract: pick parameters, describe them, list the valid answers.
 */
import type { StatKey } from "../data-types";
import { normalize } from "../normalize";
import { CHART_TYPES, effectiveness } from "../typechart";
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
import { defineTemplate, type PromptContext } from "./types";

const genLabel = (ctx: PromptContext, gen: number) => `Gen ${gen} (${ctx.ds.regionName(gen)})`;
const regionLabel = (r: string) => cap(r);
const typesInData = (ctx: PromptContext) => ctx.ds.meta.types;
const firstLetter = (name: string) => normalize(name).charAt(0).toUpperCase();
const lastLetter = (name: string) => normalize(name).slice(-1).toUpperCase();
const movesInRange = (ctx: PromptContext) => ctx.ds.moves.filter((m) => inGens(m.gen, ctx.gens));
const moveId = (m: { slug: string }) => `move:${m.slug}`;
const titleCase = (slug: string) => slug.split("-").map(cap).join(" ");

// ---------------------------------------------------------------------------
// Base stats

const statPair = defineTemplate<{ a: StatKey; b: StatKey; n: number }>({
  id: "stat-pair",
  category: "stats",
  domain: "pokemon",
  minAnswers: 8,
  text: ({ a, b, n }) => `Name a Pokémon with both base ${STAT_LABEL[a]} and base ${STAT_LABEL[b]} of ${n} or higher`,
  generateParams: (ctx) => {
    const a = pick(ctx.rng, STAT_KEYS)!;
    const b = pick(ctx.rng, STAT_KEYS.filter((k) => k !== a))!;
    const values = sortedDesc(speciesInRange(ctx).map((p) => Math.min(p.stats[a], p.stats[b])));
    const n = thresholdAtRank(values, randInt(ctx.rng, 12, 40), 5, "atLeast");
    return n ? { a, b, n } : null;
  },
  validAnswers: ({ a, b, n }, ctx) =>
    speciesInRange(ctx).filter((p) => p.stats[a] >= n && p.stats[b] >= n).map(speciesId),
});

const statExact = defineTemplate<{ stat: StatKey; n: number }>({
  id: "stat-exact",
  category: "stats",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ stat, n }) => `Name a Pokémon with a base ${STAT_LABEL[stat]} of exactly ${n}`,
  generateParams: (ctx) => {
    const stat = pick(ctx.rng, STAT_KEYS)!;
    const n = pick(ctx.rng, keysWithCount(speciesInRange(ctx), (p) => [String(p.stats[stat])], 6, 40));
    return n ? { stat, n: Number(n) } : null;
  },
  validAnswers: ({ stat, n }, ctx) => speciesInRange(ctx).filter((p) => p.stats[stat] === n).map(speciesId),
});

const statWorst = defineTemplate<{ stat: StatKey }>({
  id: "stat-worst",
  category: "stats",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ stat }) => `Name a Pokémon whose single lowest base stat is ${STAT_LABEL[stat]}`,
  generateParams: (ctx) => ({ stat: pick(ctx.rng, STAT_KEYS)! }),
  validAnswers: ({ stat }, ctx) =>
    speciesInRange(ctx)
      .filter((p) => STAT_KEYS.every((k) => k === stat || p.stats[stat] < p.stats[k]))
      .map(speciesId),
});

const statTypeLow = defineTemplate<{ stat: StatKey; type: string; n: number }>({
  id: "stat-type-low",
  category: "stats",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ stat, type, n }) => `Name ${aType(type)} Pokémon with a base ${STAT_LABEL[stat]} of ${n} or lower`,
  generateParams: (ctx) => {
    const stat = pick(ctx.rng, STAT_KEYS)!;
    const type = pick(ctx.rng, typesInData(ctx))!;
    const values = sortedAsc(speciesInRange(ctx).filter((p) => p.types.includes(type)).map((p) => p.stats[stat]));
    if (values.length < 12) return null;
    const n = thresholdAtRank(values, randInt(ctx.rng, 8, 20), 5, "atMost");
    return n ? { stat, type, n } : null;
  },
  validAnswers: ({ stat, type, n }, ctx) =>
    speciesInRange(ctx).filter((p) => p.types.includes(type) && p.stats[stat] <= n).map(speciesId),
});

// ---------------------------------------------------------------------------
// Types

const weakTo = defineTemplate<{ type: string }>({
  id: "weak-to",
  category: "types",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ type }) => `Name a Pokémon that is weak to ${typeLabel(type)}-type moves (by typing alone)`,
  generateParams: (ctx) => ({ type: pick(ctx.rng, CHART_TYPES)! }),
  validAnswers: ({ type }, ctx) => monViews(ctx).filter((v) => effectiveness(type, v.types) >= 2).map((v) => v.id),
});

const quadWeak = defineTemplate<{ type: string }>({
  id: "quad-weak",
  category: "types",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ type }) => `Name a Pokémon that takes 4× damage from ${typeLabel(type)}-type moves`,
  generateParams: (ctx) => {
    const types = CHART_TYPES.filter((t) => monViews(ctx).filter((v) => effectiveness(t, v.types) >= 4).length >= 6);
    const type = pick(ctx.rng, types);
    return type ? { type } : null;
  },
  validAnswers: ({ type }, ctx) => monViews(ctx).filter((v) => effectiveness(type, v.types) >= 4).map((v) => v.id),
});

const immuneTo = defineTemplate<{ type: string }>({
  id: "immune-to",
  category: "types",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ type }) => `Name a Pokémon whose typing makes it immune to ${typeLabel(type)}-type moves`,
  generateParams: (ctx) => {
    const types = CHART_TYPES.filter((t) => monViews(ctx).some((v) => effectiveness(t, v.types) === 0));
    const type = pick(ctx.rng, types);
    return type ? { type } : null;
  },
  validAnswers: ({ type }, ctx) => monViews(ctx).filter((v) => effectiveness(type, v.types) === 0).map((v) => v.id),
});

const secondaryType = defineTemplate<{ type: string }>({
  id: "secondary-type",
  category: "types",
  domain: "pokemon",
  minAnswers: 8,
  text: ({ type }) => `Name a Pokémon with ${typeLabel(type)} as its second type`,
  generateParams: (ctx) => {
    const type = pick(ctx.rng, keysWithCount(monViews(ctx), (v) => (v.types[1] ? [v.types[1]] : []), 8));
    return type ? { type } : null;
  },
  validAnswers: ({ type }, ctx) => monViews(ctx).filter((v) => v.types[1] === type).map((v) => v.id),
});

const typeFullyEvolved = defineTemplate<{ type: string }>({
  id: "type-fully-evolved",
  category: "types",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ type }) => `Name a fully evolved ${typeLabel(type)}-type Pokémon`,
  generateParams: (ctx) => ({ type: pick(ctx.rng, typesInData(ctx))! }),
  validAnswers: ({ type }, ctx) =>
    speciesInRange(ctx).filter((p) => p.evolvesInto.length === 0 && p.types.includes(type)).map(speciesId),
});

// ---------------------------------------------------------------------------
// Abilities

const abilityLetter = defineTemplate<{ letter: string }>({
  id: "ability-letter",
  category: "abilities",
  domain: "ability",
  minAnswers: 8,
  text: ({ letter }) => `Name an Ability whose name starts with “${letter}”`,
  generateParams: (ctx) => {
    const abilities = ctx.ds.abilities.filter((a) => inGens(a.gen, ctx.gens));
    const letter = pick(ctx.rng, keysWithCount(abilities, (a) => [firstLetter(a.name)], 8));
    return letter ? { letter } : null;
  },
  validAnswers: ({ letter }, ctx) =>
    ctx.ds.abilities.filter((a) => inGens(a.gen, ctx.gens) && firstLetter(a.name) === letter).map((a) => `ability:${a.slug}`),
});

const singleAbility = defineTemplate<Record<string, never>>({
  id: "single-ability",
  category: "abilities",
  domain: "pokemon",
  minAnswers: 10,
  text: () => "Name a Pokémon with only one possible Ability (no second Ability, no Hidden Ability)",
  generateParams: () => ({}),
  validAnswers: (_, ctx) =>
    speciesInRange(ctx).filter((p) => p.abilities.length === 1 && p.hiddenAbilities.length === 0).map(speciesId),
});

const hiddenAbilityOnly = defineTemplate<{ type: string }>({
  id: "type-hidden-ability",
  category: "abilities",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ type }) => `Name ${aType(type)} Pokémon that has a Hidden Ability`,
  generateParams: (ctx) => ({ type: pick(ctx.rng, typesInData(ctx))! }),
  validAnswers: ({ type }, ctx) =>
    monViews(ctx).filter((v) => v.types.includes(type) && v.hiddenAbilities.length > 0).map((v) => v.id),
});

// ---------------------------------------------------------------------------
// Moves

const moveLetter = defineTemplate<{ letter: string }>({
  id: "move-letter",
  category: "moves",
  domain: "move",
  minAnswers: 10,
  text: ({ letter }) => `Name a move whose name starts with “${letter}”`,
  generateParams: (ctx) => {
    const letter = pick(ctx.rng, keysWithCount(movesInRange(ctx), (m) => [firstLetter(m.name)], 10));
    return letter ? { letter } : null;
  },
  validAnswers: ({ letter }, ctx) => movesInRange(ctx).filter((m) => firstLetter(m.name) === letter).map(moveId),
});

const moveExactPower = defineTemplate<{ n: number }>({
  id: "move-exact-power",
  category: "moves",
  domain: "move",
  minAnswers: 6,
  text: ({ n }) => `Name a move with exactly ${n} base power`,
  generateParams: (ctx) => {
    const n = pick(ctx.rng, keysWithCount(movesInRange(ctx), (m) => (m.power ? [String(m.power)] : []), 6, 40));
    return n ? { n: Number(n) } : null;
  },
  validAnswers: ({ n }, ctx) => movesInRange(ctx).filter((m) => m.power === n).map(moveId),
});

const moveTypePower = defineTemplate<{ type: string; n: number }>({
  id: "move-type-power",
  category: "moves",
  domain: "move",
  minAnswers: 6,
  text: ({ type, n }) => `Name ${aType(type)} move with ${n} or more base power`,
  generateParams: (ctx) => {
    const type = pick(ctx.rng, typesInData(ctx))!;
    const values = sortedDesc(movesInRange(ctx).flatMap((m) => (m.type === type && m.power ? [m.power] : [])));
    if (values.length < 10) return null;
    const n = thresholdAtRank(values, randInt(ctx.rng, 6, 14), 5, "atLeast");
    return n ? { type, n } : null;
  },
  validAnswers: ({ type, n }, ctx) => movesInRange(ctx).filter((m) => m.type === type && (m.power ?? 0) >= n).map(moveId),
});

const moveShaky = defineTemplate<{ n: number }>({
  id: "move-shaky",
  category: "moves",
  domain: "move",
  minAnswers: 8,
  text: ({ n }) => `Name a damaging move with an accuracy of ${n} or lower`,
  generateParams: (ctx) => ({ n: pick(ctx.rng, [70, 80, 85])! }),
  validAnswers: ({ n }, ctx) =>
    movesInRange(ctx).filter((m) => m.damageClass !== "status" && m.accuracy !== null && m.accuracy <= n).map(moveId),
});

const moveLowPP = defineTemplate<{ n: number }>({
  id: "move-low-pp",
  category: "moves",
  domain: "move",
  minAnswers: 8,
  text: ({ n }) => `Name a move with a base PP of ${n} or less`,
  generateParams: () => ({ n: 5 }),
  validAnswers: ({ n }, ctx) => movesInRange(ctx).filter((m) => m.pp !== null && m.pp <= n).map(moveId),
});

const moveSlow = defineTemplate<Record<string, never>>({
  id: "move-negative-priority",
  category: "moves",
  domain: "move",
  minAnswers: 6,
  text: () => "Name a move with reduced priority (it goes after normal moves)",
  generateParams: () => ({}),
  validAnswers: (_, ctx) => movesInRange(ctx).filter((m) => m.priority < 0).map(moveId),
});

const moveMachine = defineTemplate<{ type: string }>({
  id: "move-machine-type",
  category: "moves",
  domain: "move",
  minAnswers: 8,
  text: ({ type }) => `Name ${aType(type)} move that has been available as a TM, HM or TR`,
  generateParams: (ctx) => {
    const type = pick(ctx.rng, keysWithCount(movesInRange(ctx).filter((m) => m.machine), (m) => [m.type], 8));
    return type ? { type } : null;
  },
  validAnswers: ({ type }, ctx) => movesInRange(ctx).filter((m) => m.machine && m.type === type).map(moveId),
});

const moveClassGen = defineTemplate<{ gen: number; cls: "physical" | "special" | "status" }>({
  id: "move-class-gen",
  category: "moves",
  domain: "move",
  minAnswers: 8,
  text: ({ gen, cls }, ctx) => `Name a ${cls} move introduced in ${genLabel(ctx, gen)}`,
  generateParams: (ctx) => {
    const gen = pick(ctx.rng, gensInRange(ctx));
    const cls = pick(ctx.rng, ["physical", "special", "status"] as const);
    return gen && cls ? { gen, cls } : null;
  },
  validAnswers: ({ gen, cls }, ctx) =>
    movesInRange(ctx).filter((m) => m.gen === gen && m.damageClass === cls).map(moveId),
});

// ---------------------------------------------------------------------------
// Evolution

const evoTime = defineTemplate<{ time: "day" | "night" | "dusk" }>({
  id: "evo-time",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ time }) =>
    time === "day"
      ? "Name a Pokémon that evolves during the day"
      : time === "night"
        ? "Name a Pokémon that evolves at night"
        : "Name a Pokémon that evolves at dusk",
  generateParams: (ctx) => ({ time: pick(ctx.rng, ["day", "night", "dusk"] as const)! }),
  validAnswers: ({ time }, ctx) => evolvesVia(ctx, (m) => m.timeOfDay === time),
});

const evoMove = defineTemplate<Record<string, never>>({
  id: "evo-move",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 6,
  text: () => "Name a Pokémon that evolves by knowing a particular move (or a move of a certain type)",
  generateParams: () => ({}),
  validAnswers: (_, ctx) => evolvesVia(ctx, (m) => !!m.knownMove || !!m.knownMoveType),
});

const evoLocation = defineTemplate<Record<string, never>>({
  id: "evo-location",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 5,
  text: () => "Name a Pokémon that has to level up in a special location to evolve (like a Moss Rock or Magnetic Field)",
  generateParams: () => ({}),
  validAnswers: (_, ctx) => evolvesVia(ctx, (m) => !!m.location),
});

const evoLevelLow = defineTemplate<{ n: number }>({
  id: "evo-level-low",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 8,
  text: ({ n }) => `Name a Pokémon that evolves by leveling up at level ${n} or lower`,
  generateParams: (ctx) => {
    const levels = speciesInRange(ctx).flatMap((p) =>
      p.evolution.filter((m) => m.trigger === "level-up" && m.minLevel).map((m) => m.minLevel!),
    );
    const n = thresholdAtRank(sortedAsc(levels), randInt(ctx.rng, 12, 40), 1, "atMost");
    return n ? { n } : null;
  },
  validAnswers: ({ n }, ctx) =>
    evolvesVia(ctx, (m) => m.trigger === "level-up" && m.minLevel != null && m.minLevel <= n),
});

const evoTwoStage = defineTemplate<Record<string, never>>({
  id: "evo-two-stage",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 10,
  text: () => "Name the final stage of a two-stage evolution line",
  generateParams: () => ({}),
  validAnswers: (_, ctx) =>
    speciesInRange(ctx)
      .filter((p) => {
        if (p.evolvesInto.length || !p.evolvesFrom) return false;
        return !ctx.ds.speciesById.get(p.evolvesFrom)?.evolvesFrom;
      })
      .map(speciesId),
});

const evoFirstOfThree = defineTemplate<Record<string, never>>({
  id: "evo-first-of-three",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 10,
  text: () => "Name the first stage of a three-stage evolution line",
  generateParams: () => ({}),
  validAnswers: (_, ctx) =>
    speciesInRange(ctx)
      .filter((p) => !p.evolvesFrom && p.evolvesInto.some((id) => ctx.ds.speciesById.get(id)?.evolvesInto.length))
      .map(speciesId),
});

const evoMiddle = defineTemplate<Record<string, never>>({
  id: "evo-middle",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 10,
  text: () => "Name a Pokémon that is the middle stage of a three-stage evolution line",
  generateParams: () => ({}),
  validAnswers: (_, ctx) =>
    speciesInRange(ctx)
      .filter((p) => p.evolvesFrom !== null && p.evolvesInto.length > 0 && !!ctx.ds.speciesById.get(p.evolvesFrom))
      .map(speciesId),
});

const STONE_SLUGS = [
  "fire-stone", "water-stone", "thunder-stone", "leaf-stone", "moon-stone",
  "sun-stone", "shiny-stone", "dusk-stone", "dawn-stone", "ice-stone",
];

const evoSpecificStone = defineTemplate<{ stone: string }>({
  id: "evo-specific-stone",
  category: "evolution",
  domain: "pokemon",
  minAnswers: 5,
  text: ({ stone }) => `Name a Pokémon that evolves with a ${titleCase(stone)}`,
  generateParams: (ctx) => {
    const stones = STONE_SLUGS.filter((s) => evolvesVia(ctx, (m) => m.trigger === "use-item" && m.item === s).length >= 5);
    const stone = pick(ctx.rng, stones);
    return stone ? { stone } : null;
  },
  validAnswers: ({ stone }, ctx) => evolvesVia(ctx, (m) => m.trigger === "use-item" && m.item === stone),
});

// ---------------------------------------------------------------------------
// Generations & names

const nameEnds = defineTemplate<{ letter: string }>({
  id: "name-ends",
  category: "generations",
  domain: "pokemon",
  minAnswers: 8,
  text: ({ letter }) => `Name a Pokémon whose name ends with “${letter}”`,
  generateParams: (ctx) => {
    const letter = pick(ctx.rng, keysWithCount(speciesInRange(ctx), (p) => [lastLetter(p.name)], 8, 90));
    return letter ? { letter } : null;
  },
  validAnswers: ({ letter }, ctx) => speciesInRange(ctx).filter((p) => lastLetter(p.name) === letter).map(speciesId),
});

const nameContains = defineTemplate<{ letter: string }>({
  id: "name-contains",
  category: "generations",
  domain: "pokemon",
  minAnswers: 8,
  text: ({ letter }) => `Name a Pokémon whose name contains the letter “${letter}”`,
  generateParams: (ctx) => {
    const letters = keysWithCount(
      speciesInRange(ctx),
      (p) => [...new Set(normalize(p.name).toUpperCase().replace(/[^A-Z]/g, ""))],
      8,
      70,
    );
    const letter = pick(ctx.rng, letters);
    return letter ? { letter } : null;
  },
  validAnswers: ({ letter }, ctx) =>
    speciesInRange(ctx).filter((p) => normalize(p.name).toUpperCase().includes(letter)).map(speciesId),
});

const nameLong = defineTemplate<{ n: number }>({
  id: "name-long",
  category: "generations",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ n }) => `Name a Pokémon whose name is ${n} letters or longer`,
  generateParams: (ctx) => ({ n: pick(ctx.rng, [9, 10])! }),
  validAnswers: ({ n }, ctx) => speciesInRange(ctx).filter((p) => normalize(p.name).length >= n).map(speciesId),
});

const genFullyEvolved = defineTemplate<{ gen: number }>({
  id: "gen-fully-evolved",
  category: "generations",
  domain: "pokemon",
  minAnswers: 12,
  text: ({ gen }, ctx) => `Name a fully evolved Pokémon introduced in ${genLabel(ctx, gen)}`,
  generateParams: (ctx) => {
    const gen = pick(ctx.rng, gensInRange(ctx));
    return gen ? { gen } : null;
  },
  validAnswers: ({ gen }, ctx) =>
    ctx.ds.pokemon.filter((p) => p.gen === gen && p.evolvesInto.length === 0).map(speciesId),
});

// ---------------------------------------------------------------------------
// Legendaries & special groups

const mascot = defineTemplate<Record<string, never>>({
  id: "mascot",
  category: "groups",
  domain: "pokemon",
  minAnswers: 6,
  text: () => "Name a game mascot: a Pokémon that has been the face of a main-series game",
  generateParams: () => ({}),
  validAnswers: (_, ctx) =>
    (ctx.ds.groups.get("mascot") ?? [])
      .map((slug) => ctx.ds.speciesBySlug.get(slug))
      .filter((p) => p && inGens(p.gen, ctx.gens))
      .map((p) => speciesId(p!)),
});

const pseudoLegendary = defineTemplate<Record<string, never>>({
  id: "pseudo-legendary",
  category: "groups",
  domain: "pokemon",
  minAnswers: 5,
  text: () => "Name a pseudo-legendary Pokémon (a non-Legendary, three-stage line that ends at 600 base stat total)",
  generateParams: () => ({}),
  validAnswers: (_, ctx) =>
    speciesInRange(ctx)
      .filter((p) => {
        if (p.legendary || p.mythical || p.bst !== 600 || p.evolvesInto.length || !p.evolvesFrom) return false;
        return !!ctx.ds.speciesById.get(p.evolvesFrom)?.evolvesFrom;
      })
      .map(speciesId),
});

const legendaryGen = defineTemplate<{ gen: number }>({
  id: "legendary-gen",
  category: "groups",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ gen }, ctx) => `Name a Legendary or Mythical Pokémon introduced in ${genLabel(ctx, gen)}`,
  generateParams: (ctx) => {
    const gen = pick(ctx.rng, gensInRange(ctx));
    return gen ? { gen } : null;
  },
  validAnswers: ({ gen }, ctx) =>
    ctx.ds.pokemon.filter((p) => p.gen === gen && (p.legendary || p.mythical)).map(speciesId),
});

// ---------------------------------------------------------------------------
// Pokédex trivia

const habitat = defineTemplate<{ habitat: string }>({
  id: "habitat",
  category: "pokedex",
  domain: "pokemon",
  minAnswers: 8,
  text: ({ habitat }) => `Name a Pokémon whose Pokédex habitat is ${habitat === "waters-edge" ? "Water's Edge" : titleCase(habitat)}`,
  generateParams: (ctx) => {
    const habitat = pick(ctx.rng, keysWithCount(speciesInRange(ctx), (p) => (p.habitat ? [p.habitat] : []), 8));
    return habitat ? { habitat } : null;
  },
  validAnswers: ({ habitat }, ctx) => speciesInRange(ctx).filter((p) => p.habitat === habitat).map(speciesId),
});

const SHAPE_LABEL: Record<string, string> = {
  quadruped: "Quadruped", upright: "Upright", armor: "Armor", squiggle: "Squiggle", "bug-wings": "Bug Wings",
  wings: "Wings", humanoid: "Humanoid", legs: "Legs", blob: "Blob", heads: "Heads", tentacles: "Tentacles",
  arms: "Arms", fish: "Fish", ball: "Ball",
};

const shape = defineTemplate<{ shape: string }>({
  id: "shape",
  category: "pokedex",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ shape }) => `Name a Pokémon whose Pokédex body shape is “${SHAPE_LABEL[shape]}”`,
  generateParams: (ctx) => {
    const shape = pick(ctx.rng, keysWithCount(speciesInRange(ctx), (p) => (p.shape ? [p.shape] : []), 10).filter((s) => s in SHAPE_LABEL));
    return shape ? { shape } : null;
  },
  validAnswers: ({ shape }, ctx) => speciesInRange(ctx).filter((p) => p.shape === shape).map(speciesId),
});

const catchRate = defineTemplate<{ kind: "easy" | "hard" }>({
  id: "catch-rate",
  category: "pokedex",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ kind }) =>
    kind === "easy"
      ? "Name a Pokémon with the highest possible catch rate (255)"
      : "Name a Pokémon with the lowest possible catch rate (3 or less)",
  generateParams: (ctx) => ({ kind: ctx.rng() < 0.5 ? ("easy" as const) : ("hard" as const) }),
  validAnswers: ({ kind }, ctx) =>
    speciesInRange(ctx)
      .filter((p) => (kind === "easy" ? p.captureRate >= 255 : p.captureRate <= 3))
      .map(speciesId),
});

const colorType = defineTemplate<{ color: string; type: string }>({
  id: "color-type",
  category: "pokedex",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ color, type }) => `Name a ${cap(color)} Pokémon that is ${typeLabel(type)}-type`,
  generateParams: (ctx) => {
    const key = pick(ctx.rng, keysWithCount(speciesInRange(ctx), (p) => p.types.map((t) => `${p.color}/${t}`), 6));
    if (!key) return null;
    const [color, type] = key.split("/");
    return { color, type };
  },
  validAnswers: ({ color, type }, ctx) =>
    speciesInRange(ctx).filter((p) => p.color === color && p.types.includes(type)).map(speciesId),
});

const short = defineTemplate<{ m: number }>({
  id: "short",
  category: "pokedex",
  domain: "pokemon",
  minAnswers: 10,
  text: ({ m }) => `Name a Pokémon that is ${m.toFixed(1)} m tall or shorter`,
  generateParams: (ctx) => {
    const dm = thresholdAtRank(sortedAsc(speciesInRange(ctx).map((p) => p.heightDm)), randInt(ctx.rng, 15, 50), 1, "atMost");
    return dm ? { m: dm / 10 } : null;
  },
  validAnswers: ({ m }, ctx) => speciesInRange(ctx).filter((p) => p.heightDm <= Math.round(m * 10)).map(speciesId),
});

const eggGroupPair = defineTemplate<{ a: string; b: string }>({
  id: "egg-group-pair",
  category: "pokedex",
  domain: "pokemon",
  minAnswers: 6,
  text: ({ a, b }) => `Name a Pokémon that is in both the ${EGG_GROUP_LABEL[a]} and ${EGG_GROUP_LABEL[b]} Egg Groups`,
  generateParams: (ctx) => {
    const pairs = keysWithCount(
      speciesInRange(ctx).filter((p) => p.eggGroups.length === 2),
      (p) => [[...p.eggGroups].sort().join("/")],
      6,
    ).filter((k) => k.split("/").every((g) => g in EGG_GROUP_LABEL && g !== "no-eggs"));
    const pair = pick(ctx.rng, pairs);
    if (!pair) return null;
    const [a, b] = pair.split("/");
    return { a, b };
  },
  validAnswers: ({ a, b }, ctx) =>
    speciesInRange(ctx).filter((p) => p.eggGroups.includes(a) && p.eggGroups.includes(b)).map(speciesId),
});

// ---------------------------------------------------------------------------
// Characters

const eliteFourRegion = defineTemplate<{ region: string }>({
  id: "elite-four-region",
  category: "characters",
  domain: "character",
  minAnswers: 5,
  text: ({ region }) => `Name a member of the ${regionLabel(region)} Elite Four`,
  generateParams: (ctx) => {
    const region = pick(ctx.rng, loreRegions(ctx, "elite-four", 4));
    return region ? { region } : null;
  },
  validAnswers: ({ region }, ctx) => loreMembers(ctx, "elite-four", region),
});

// ---------------------------------------------------------------------------
// Items

const itemWhere = (id: string, pred: (i: { group: string; category: string }) => boolean, text: string, minAnswers: number) =>
  defineTemplate<Record<string, never>>({
    id,
    category: "items",
    domain: "item",
    minAnswers,
    text: () => text,
    generateParams: () => ({}),
    validAnswers: (_, ctx) => ctx.ds.items.filter(pred).map((i) => `item:${i.slug}`),
  });

const plate = itemWhere("plate", (i) => i.group === "plate", "Name a Plate (the type-changing items for Arceus)", 8);
const zCrystal = itemWhere("z-crystal", (i) => i.group === "z-crystal", "Name a Z-Crystal", 10);
const fossilItem = itemWhere("fossil-item", (i) => i.group === "fossil", "Name a fossil item that can be revived", 6);
const mint = itemWhere("mint", (i) => i.group === "mint", "Name a Mint (the items that change a Pokémon's Nature stats)", 8);
const vitamin = itemWhere("vitamin", (i) => i.group === "vitamin", "Name a vitamin or training item (like HP Up or Rare Candy)", 10);
const apricornBall = itemWhere("apricorn-ball", (i) => i.category === "apricorn-balls", "Name a Poké Ball made from Apricorns", 6);
const specialBall = itemWhere("special-ball", (i) => i.category === "special-balls", "Name a special Poké Ball (not a Poké, Great, Ultra or Master Ball)", 8);
const typeBoost = itemWhere("type-boost-item", (i) => i.category === "type-enhancement", "Name a held item that boosts one type's moves (like Charcoal or Mystic Water)", 8);
const resistBerry = itemWhere("resist-berry", (i) => i.category === "type-protection", "Name a Berry that weakens a super-effective hit of one type", 8);
const badHeld = itemWhere("bad-held-item", (i) => i.category === "bad-held-items", "Name a held item with a downside (like Toxic Orb or Iron Ball)", 5);

// ---------------------------------------------------------------------------
// Places

const townLetter = defineTemplate<{ letter: string }>({
  id: "town-letter",
  category: "places",
  domain: "place",
  minAnswers: 6,
  text: ({ letter }) => `Name a city or town from the Pokémon world that starts with “${letter}”`,
  generateParams: (ctx) => {
    const towns = loreMembers(ctx, "towns");
    const letter = pick(ctx.rng, keysWithCount(towns, (id) => [firstLetter(ctx.ds.get(id)?.name ?? "")], 6));
    return letter ? { letter } : null;
  },
  validAnswers: ({ letter }, ctx) => loreMembers(ctx, "towns").filter((id) => firstLetter(ctx.ds.get(id)?.name ?? "") === letter),
});

// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const EXTRA_TEMPLATES: import("./types").PromptTemplate<any>[] = [
  statPair, statExact, statWorst, statTypeLow,
  weakTo, quadWeak, immuneTo, secondaryType, typeFullyEvolved,
  abilityLetter, singleAbility, hiddenAbilityOnly,
  moveLetter, moveExactPower, moveTypePower, moveShaky, moveLowPP, moveSlow, moveMachine, moveClassGen,
  evoTime, evoMove, evoLocation, evoLevelLow, evoTwoStage, evoFirstOfThree, evoMiddle, evoSpecificStone,
  nameEnds, nameContains, nameLong, genFullyEvolved,
  mascot, pseudoLegendary, legendaryGen,
  habitat, shape, catchRate, colorType, short, eggGroupPair,
  eliteFourRegion,
  plate, zCrystal, fossilItem, mint, vitamin, apricornBall, specialBall, typeBoost, resistBerry, badHeld,
  townLetter,
];
