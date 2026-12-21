import { describe, expect, it } from "vitest";
import { ALL_CATEGORY_IDS, ALL_GENS, CATEGORIES, DIFFICULTY_CATEGORIES, DIFFICULTY_IDS, KANTO_GENS, gensChipLabel, matchingHostPreset, toggleGenChip, type GenRange } from "../src/shared/categories";
import { getDataset } from "../src/engine/dataset";
import { generatePrompt, instantiate, scoreAnswer } from "../src/engine/prompts/generate";
import { TEMPLATES, TEMPLATE_BY_ID } from "../src/engine/prompts/templates";
import { judgeAnswer } from "../src/engine/matcher";
import { mulberry32 } from "../src/engine/random";
import { effectiveness } from "../src/engine/typechart";
import { DEFAULT_SETTINGS } from "../src/shared/protocol";

const ds = getDataset();
const RANGES: GenRange[] = [
  { min: 1, max: 9 },
  { min: 1, max: 4 },
  { min: 1, max: 1 },
  { min: 5, max: 9 },
  { min: 9, max: 9 },
];

describe("template registry", () => {
  it("has at least 25 templates with unique ids", () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(25);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
  });

  it("covers every lobby category", () => {
    const covered = new Set(TEMPLATES.map((t) => t.category));
    for (const c of CATEGORIES) expect(covered).toContain(c.id);
  });

  it("asks for at least 5 answers on every template", () => {
    for (const t of TEMPLATES) expect(t.minAnswers, t.id).toBeGreaterThanOrEqual(5);
  });
});

describe("prompt generation", () => {
  it("every template can produce a prompt with the full Pokédex", () => {
    const rng = mulberry32(7);
    for (const t of TEMPLATES) {
      let prompt = null;
      for (let i = 0; i < 30 && !prompt; i++) prompt = instantiate(t, { ds, gens: RANGES[0], rng });
      expect(prompt, t.id).not.toBeNull();
    }
  });

  it("never returns a prompt below its template's minimum answer count", () => {
    for (const gens of RANGES) {
      const rng = mulberry32(gens.min * 10 + gens.max);
      for (const t of TEMPLATES) {
        for (let i = 0; i < 15; i++) {
          const p = instantiate(t, { ds, gens, rng });
          if (p) expect(p.key.answers.size, `${t.id} ${p.text}`).toBeGreaterThanOrEqual(t.minAnswers);
        }
      }
    }
  });

  it("only uses answers from the prompt's domain", () => {
    const rng = mulberry32(3);
    for (const t of TEMPLATES) {
      const p = instantiate(t, { ds, gens: RANGES[0], rng });
      if (!p) continue;
      for (const id of p.key.qualifiers) {
        expect(ds.get(id), `${t.id}: ${id}`).toBeDefined();
        expect(ds.get(id)!.domain, `${t.id}: ${id}`).toBe(t.domain);
      }
    }
  });

  it("respects the generation filter for Pokémon answers", () => {
    const rng = mulberry32(11);
    const gens = { min: 1, max: 1 };
    for (let i = 0; i < 60; i++) {
      const p = generatePrompt(ds, { gens, rng, categories: ["stats", "types", "pokedex", "groups"] });
      expect(p).not.toBeNull();
      expect(p!.scope).toBe("Gen 1 only");
      for (const id of p!.key.answers) {
        const slug = id.slice("pokemon:".length);
        const gen = ds.speciesBySlug.get(slug)?.gen ?? 1;
        expect(gen, `${p!.text}: ${id}`).toBe(1);
      }
    }
  });

  it("only picks templates from the selected categories", () => {
    const rng = mulberry32(5);
    for (const category of ALL_CATEGORY_IDS) {
      const p = generatePrompt(ds, { gens: RANGES[0], rng, categories: [category] });
      expect(p, category).not.toBeNull();
      expect(p!.category).toBe(category);
    }
  });

  it("can always find a prompt for any category under any generation filter", () => {
    const rng = mulberry32(99);
    for (const gens of RANGES) {
      for (let i = 0; i < 20; i++) expect(generatePrompt(ds, { gens, rng })).not.toBeNull();
    }
  });

  it("avoids recently used prompt texts when it can", () => {
    const rng = mulberry32(1);
    const avoid = new Set<string>();
    for (let i = 0; i < 15; i++) {
      const p = generatePrompt(ds, { gens: RANGES[0], rng, categories: ["types"], avoid })!;
      expect(avoid.has(p.text)).toBe(false);
      avoid.add(p.text);
    }
  });

  it("matches the examples from the brief", () => {
    const ctx = { ds, gens: RANGES[0], rng: Math.random };
    const fireGen3 = instantiate(TEMPLATE_BY_ID.get("type-gen")!, ctx, { type: "fire", gen: 3 })!;
    expect(fireGen3.text).toBe("Name a Fire-type Pokémon introduced in Gen 3 (Hoenn)");
    expect(fireGen3.key.answers).toContain("pokemon:blaziken");
    expect(fireGen3.key.answers).not.toContain("pokemon:charizard");

    const spa = instantiate(TEMPLATE_BY_ID.get("stat-high")!, ctx, { stat: "spa", n: 120 })!;
    expect(spa.key.answers).toContain("pokemon:alakazam");
    expect(spa.key.answers).not.toContain("pokemon:machamp");

    const trade = instantiate(TEMPLATE_BY_ID.get("evo-trade")!, ctx, {})!;
    expect(trade.key.answers).toContain("pokemon:kadabra");
    expect(trade.key.answers).toContain("pokemon:haunter");

    const levitate = instantiate(TEMPLATE_BY_ID.get("ability")!, ctx, { ability: "levitate" })!;
    expect(levitate.text).toBe("Name a Pokémon that can have the Ability Levitate");
    expect(levitate.key.answers).toContain("pokemon:bronzong");
    // Gengar lost Levitate in Gen 7; the data reflects current games.
    expect(levitate.key.answers).not.toContain("pokemon:gengar");

    const dragonMoves = instantiate(TEMPLATE_BY_ID.get("move-type")!, ctx, { type: "dragon" })!;
    expect(dragonMoves.key.answers).toContain("move:outrage");
    expect(dragonMoves.key.answers).toContain("move:draco-meteor");
  });
});

describe("rarity scoring", () => {
  it("awards more points for obscure answers than famous ones", () => {
    const ctx = { ds, gens: RANGES[0], rng: Math.random };
    const fire = instantiate(TEMPLATE_BY_ID.get("type")!, ctx, { type: "fire" })!;
    const charizard = scoreAnswer(fire, "pokemon:charizard");
    const litleo = scoreAnswer(fire, "pokemon:litleo");
    expect(litleo.points).toBeGreaterThan(charizard.points);
    expect(charizard.tier).toBe("common");
  });

  it("shifts toward real usage once there is history", () => {
    const ctx = { ds, gens: RANGES[0], rng: Math.random };
    const fire = instantiate(TEMPLATE_BY_ID.get("type")!, ctx, { type: "fire" })!;
    // Everyone has been saying Litleo, nobody says Charizard.
    const usage = (id: string) => (id === "pokemon:litleo" ? 500 : 0);
    expect(scoreAnswer(fire, "pokemon:litleo", usage).points).toBeLessThan(
      scoreAnswer(fire, "pokemon:charizard", usage).points,
    );
  });
});
describe("newer templates", () => {
  const ctx = { ds, gens: RANGES[0], rng: Math.random };
  const answers = (id: string, params: unknown = {}) => instantiate(TEMPLATE_BY_ID.get(id)!, ctx, params)!.key.answers;

  it("gets the type chart right", () => {
    expect(effectiveness("ice", ["dragon", "ground"])).toBe(4);
    expect(effectiveness("ground", ["flying"])).toBe(0);
    expect(effectiveness("normal", ["ghost", "poison"])).toBe(0);
    expect(effectiveness("fire", ["grass", "steel"])).toBe(4);
    expect(effectiveness("water", ["water", "dragon"])).toBe(0.25);
  });

  it("builds weakness and immunity answer keys from typing", () => {
    expect(answers("quad-weak", { type: "ice" })).toContain("pokemon:garchomp");
    expect(answers("quad-weak", { type: "ice" })).not.toContain("pokemon:charizard");
    expect(answers("weak-to", { type: "fire" })).toContain("pokemon:venusaur");
    expect(answers("immune-to", { type: "ground" })).toContain("pokemon:pidgeot");
    expect(answers("immune-to", { type: "ground" })).not.toContain("pokemon:onix");
  });

  it("knows evolution stages", () => {
    expect(answers("evo-two-stage")).toContain("pokemon:raticate");
    expect(answers("evo-two-stage")).not.toContain("pokemon:charizard");
    expect(answers("evo-first-of-three")).toContain("pokemon:charmander");
    expect(answers("evo-middle")).toContain("pokemon:charmeleon");
    for (const mon of ["dragonite", "tyranitar", "garchomp"]) expect(answers("pseudo-legendary")).toContain(`pokemon:${mon}`);
    expect(answers("pseudo-legendary")).not.toContain("pokemon:mewtwo");
  });

  it("covers items, moves and stats", () => {
    expect(answers("plate")).toContain("item:flame-plate");
    expect([...answers("z-crystal")].some((id) => id.startsWith("item:firium-z"))).toBe(true);
    expect(answers("move-negative-priority")).toContain("move:counter");
    expect(answers("stat-pair", { a: "atk", b: "spe", n: 100 })).toContain("pokemon:garchomp");
    expect(answers("stat-pair", { a: "atk", b: "spe", n: 100 })).not.toContain("pokemon:snorlax");
  });

  it("defaults new rooms to Party, without the Pokédex-complete categories", () => {
    expect(DEFAULT_SETTINGS.difficulty).toBe("party");
    expect(DEFAULT_SETTINGS.categories).toEqual(DIFFICULTY_CATEGORIES.party);
    expect(DEFAULT_SETTINGS.categories).not.toContain("stats");
    expect(DEFAULT_SETTINGS.categories).not.toContain("pokedex");
    expect(matchingHostPreset(DEFAULT_SETTINGS)).toBeNull();
  });
  it("accepts berries without the word Berry", () => {
    const berries = instantiate(TEMPLATE_BY_ID.get("berry")!, ctx, {})!;
    const used = new Set<string>();
    const oran = judgeAnswer(ds, berries.key, "oran", used);
    expect(oran.status).toBe("accepted");
    expect("entity" in oran && oran.entity.name).toBe("Oran Berry");
    expect(judgeAnswer(ds, berries.key, "Sitrus Berry", used).status).toBe("accepted");
    // A bare berry name can't be used to claim a non-berry answer.
    expect(judgeAnswer(ds, instantiate(TEMPLATE_BY_ID.get("pokeball")!, ctx, {})!.key, "oran", used).status).not.toBe("accepted");
  });
});

describe("difficulty", () => {
  it("tags every template as easy, party, or hard", () => {
    for (const t of TEMPLATES) expect(DIFFICULTY_IDS, t.id).toContain(t.difficulty);
    expect(TEMPLATES.some((t) => t.difficulty === "easy")).toBe(true);
    expect(TEMPLATES.some((t) => t.difficulty === "party")).toBe(true);
    expect(TEMPLATES.some((t) => t.difficulty === "hard")).toBe(true);
  });

  it("gates stats-thresholds, priority, catch rate and letter abilities behind Pokédex Complete", () => {
    for (const id of ["stat-high", "stat-pair", "move-priority", "move-negative-priority", "catch-rate", "ability-letter"]) {
      expect(TEMPLATE_BY_ID.get(id)?.difficulty, id).toBe("hard");
    }
  });

  it("keeps Party questions in the middle: types, starters, gyms, evolutions, famous Pokémon", () => {
    for (const id of ["type", "starter", "gym-leader", "evo-trade", "legendary"]) {
      expect(TEMPLATE_BY_ID.get(id)?.difficulty, id).toBe("easy");
    }
    for (const id of ["mono-type", "weak-to", "ability", "evo-held-item"]) {
      expect(TEMPLATE_BY_ID.get(id)?.difficulty, id).toBe("party");
    }
  });

  it("never deals a harder prompt than the room asked for", () => {
    const rng = mulberry32(21);
    for (const difficulty of DIFFICULTY_IDS) {
      for (let i = 0; i < 80; i++) {
        const p = generatePrompt(ds, { gens: RANGES[0], rng, difficulty, categories: DIFFICULTY_CATEGORIES[difficulty] });
        expect(p, difficulty).not.toBeNull();
        const t = TEMPLATE_BY_ID.get(p!.templateId)!;
        if (difficulty === "easy") expect(t.difficulty).toBe("easy");
        if (difficulty === "party") expect(["easy", "party"]).toContain(t.difficulty);
      }
    }
  });

  it("can still find a prompt on Easy or Party under a generation filter", () => {
    const rng = mulberry32(42);
    for (const gens of RANGES) {
      expect(generatePrompt(ds, { gens, rng, difficulty: "easy" })).not.toBeNull();
      expect(generatePrompt(ds, { gens, rng, difficulty: "party" })).not.toBeNull();
    }
  });
});

describe("generation chips", () => {
  it("expands, shrinks endpoints, and isolates a middle gen", () => {
    expect(toggleGenChip(ALL_GENS, 9)).toEqual({ min: 1, max: 8 });
    expect(toggleGenChip(ALL_GENS, 1)).toEqual({ min: 2, max: 9 });
    expect(toggleGenChip(ALL_GENS, 5)).toEqual({ min: 5, max: 5 });
    expect(toggleGenChip(KANTO_GENS, 3)).toEqual({ min: 1, max: 3 });
    expect(toggleGenChip(KANTO_GENS, 1)).toEqual(KANTO_GENS);
    expect(toggleGenChip({ min: 1, max: 3 }, 1)).toEqual({ min: 2, max: 3 });
  });

  it("labels the lobby the way a host talks", () => {
    expect(gensChipLabel(ALL_GENS)).toBe("All");
    expect(gensChipLabel(KANTO_GENS)).toBe("Kanto");
    expect(gensChipLabel({ min: 5, max: 5 })).toBe("Gen 5");
    expect(gensChipLabel({ min: 1, max: 3 })).toBe("Gen 1–3");
  });

  it("Kanto only only changes gens, not the whole night", () => {
    expect(matchingHostPreset({ difficulty: "party", categories: DIFFICULTY_CATEGORIES.party, gens: KANTO_GENS })).toBe("kantoNight");
    expect(matchingHostPreset({ difficulty: "hard", categories: ALL_CATEGORY_IDS, gens: KANTO_GENS })).toBeNull();
  });
});