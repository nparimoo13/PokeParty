import { describe, expect, it } from "vitest";
import { ALL_CATEGORY_IDS, CATEGORIES, type GenRange } from "../src/shared/categories";
import { getDataset } from "../src/engine/dataset";
import { generatePrompt, instantiate, scoreAnswer } from "../src/engine/prompts/generate";
import { TEMPLATES, TEMPLATE_BY_ID } from "../src/engine/prompts/templates";
import { mulberry32 } from "../src/engine/random";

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
