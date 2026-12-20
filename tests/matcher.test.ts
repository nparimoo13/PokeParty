import { describe, expect, it } from "vitest";
import { getDataset } from "../src/engine/dataset";
import { editDistance, typoBudget } from "../src/engine/fuzzy";
import { buildAnswerKey, judgeAnswer, type AnswerKey } from "../src/engine/matcher";
import { normalize } from "../src/engine/normalize";
import { instantiate } from "../src/engine/prompts/generate";
import { TEMPLATE_BY_ID } from "../src/engine/prompts/templates";

const ds = getDataset();
const ALL = { min: 1, max: 9 };

function keyFor(templateId: string, params: unknown, gens = ALL): AnswerKey {
  const prompt = instantiate(TEMPLATE_BY_ID.get(templateId)!, { ds, gens, rng: Math.random }, params);
  if (!prompt) throw new Error(`no prompt for ${templateId}`);
  return prompt.key;
}

/** Judge a sequence of inputs, claiming each accepted answer like the game does. */
function play(key: AnswerKey, inputs: string[]) {
  const used = new Set<string>();
  return inputs.map((input) => {
    const v = judgeAnswer(ds, key, input, used);
    if (v.status === "accepted") used.add(v.entity.id);
    return { status: v.status, name: "entity" in v ? v.entity.name : null };
  });
}

const allPokemon = () => buildAnswerKey(ds, "pokemon", ds.byDomain.get("pokemon")!.map((e) => e.id));

describe("normalize", () => {
  it.each([
    ["Mr. Mime", "mrmime"],
    ["Farfetch’d", "farfetchd"],
    ["Farfetch'd", "farfetchd"],
    ["Flabébé", "flabebe"],
    ["Nidoran♀", "nidoranf"],
    ["Type: Null", "typenull"],
    ["Poké Ball", "pokeball"],
    ["  HO-OH ", "hooh"],
    ["Tate & Liza", "tateandliza"],
  ])("%s → %s", (input, expected) => {
    expect(normalize(input)).toBe(expected);
  });
});

describe("editDistance", () => {
  it("counts substitutions, insertions and deletions", () => {
    expect(editDistance("charzard", "charizard")).toBe(1);
    expect(editDistance("kitten", "sitting")).toBe(3);
  });

  it("counts an adjacent transposition as one edit", () => {
    expect(editDistance("pikahcu", "pikachu")).toBe(1);
  });

  it("bails out over budget", () => {
    expect(editDistance("bulbasaur", "zapdos", 2)).toBe(3);
  });

  it("forgives nothing on very short names", () => {
    expect(typoBudget(3)).toBe(0);
    expect(typoBudget(8)).toBeGreaterThan(0);
  });
});

describe("fuzzy matching", () => {
  it("accepts common misspellings", () => {
    const key = allPokemon();
    expect(play(key, ["charzard"])[0]).toEqual({ status: "accepted", name: "Charizard" });
    expect(play(key, ["pikachoo"])[0]).toEqual({ status: "accepted", name: "Pikachu" });
    expect(play(key, ["gyrados"])[0]).toEqual({ status: "accepted", name: "Gyarados" });
    expect(play(key, ["ninetails"])[0]).toEqual({ status: "accepted", name: "Ninetales" });
  });

  it("forgives one typo on four-letter inputs", () => {
    expect(play(keyFor("region", {}), ["Hoen"])[0]).toEqual({ status: "accepted", name: "Hoenn" });
    expect(play(allPokemon(), ["onyx"])[0]).toEqual({ status: "accepted", name: "Onix" });
  });

  it("rejects gibberish and too-distant guesses", () => {
    const key = allPokemon();
    expect(play(key, ["xyzzy"])[0].status).toBe("unknown");
    expect(play(key, [""])[0].status).toBe("unknown");
    expect(play(key, ["chrzrd"])[0].status).toBe("unknown");
  });

  it("never 'corrects' an exact wrong answer into a right one", () => {
    // Raichu is real but not Fire-type; it must not fuzz into some valid answer.
    const key = keyFor("type", { type: "fire" });
    expect(play(key, ["Raichu"])[0]).toEqual({ status: "wrong", name: "Raichu" });
  });

  it("prefers a valid answer when a typo is equally close to several names", () => {
    // "nidorin" is one edit from both Nidorina and Nidorino; both are Poison-type.
    const key = keyFor("type", { type: "poison" });
    const [first, second] = play(key, ["nidorin", "nidorin"]);
    expect(first.status).toBe("accepted");
    expect(second.status).toBe("accepted");
    expect(first.name).not.toBe(second.name);
  });
});

describe("aliases and spellings", () => {
  it.each([
    ["mr mime", "Mr. Mime"],
    ["MR. MIME", "Mr. Mime"],
    ["farfetchd", "Farfetch’d"],
    ["Farfetch'd", "Farfetch’d"],
    ["flabebe", "Flabébé"],
    ["type null", "Type: Null"],
    ["ho oh", "Ho-Oh"],
    ["porygon z", "Porygon-Z"],
    ["mime jr", "Mime Jr."],
    ["nidoran female", "Nidoran♀"],
    ["nidoran m", "Nidoran♂"],
  ])("%s → %s", (input, name) => {
    expect(play(allPokemon(), [input])[0]).toEqual({ status: "accepted", name });
  });

  it("plain 'Nidoran' claims whichever Nidoran is still free", () => {
    const results = play(allPokemon(), ["nidoran", "nidoran", "nidoran"]);
    expect(results.map((r) => r.status)).toEqual(["accepted", "accepted", "duplicate"]);
    expect(new Set(results.slice(0, 2).map((r) => r.name))).toEqual(new Set(["Nidoran♀", "Nidoran♂"]));
  });

  it("resolves regional form spellings", () => {
    const key = keyFor("type", { type: "ice" });
    for (const input of ["Alolan Vulpix", "alola vulpix", "vulpix-alola", "Vulpix Alolan"]) {
      expect(play(key, [input])[0]).toEqual({ status: "accepted", name: "Alolan Vulpix" });
    }
  });

  it("handles character titles and nicknames", () => {
    const professors = keyFor("professor", {});
    expect(play(professors, ["Prof Oak"])[0]).toEqual({ status: "accepted", name: "Professor Oak" });
    expect(play(professors, ["oak"])[0]).toEqual({ status: "accepted", name: "Professor Oak" });
    expect(play(professors, ["Professor Oak", "Oak"]).map((r) => r.status)).toEqual(["accepted", "duplicate"]);

    const kanto = keyFor("gym-leader-region", { region: "kanto" });
    expect(play(kanto, ["Lt. Surge"])[0].status).toBe("accepted");
    expect(play(kanto, ["surge"])[0]).toEqual({ status: "accepted", name: "Lt. Surge" });
    expect(play(kanto, ["Brock", "Misty", "Cynthia"]).map((r) => r.status)).toEqual(["accepted", "accepted", "wrong"]);
  });

  it("treats a person in several lists as one answer", () => {
    const key = keyFor("league-region", { region: "kanto" });
    // Lance is both a Kanto Elite Four member and Champion.
    expect(play(key, ["Lance", "lance"]).map((r) => r.status)).toEqual(["accepted", "duplicate"]);
  });

  it("matches moves and items regardless of punctuation and old names", () => {
    const bug = keyFor("move-type", { type: "bug" });
    expect(play(bug, ["uturn"])[0]).toEqual({ status: "accepted", name: "U-turn" });
    const normal = keyFor("move-type", { type: "normal" });
    expect(play(normal, ["Vice Grip"])[0].status).toBe("accepted");
    const balls = keyFor("pokeball", {});
    expect(play(balls, ["pokeball", "Poké Ball", "great ball"]).map((r) => r.status)).toEqual([
      "accepted",
      "duplicate",
      "accepted",
    ]);
  });
});

describe("duplicates", () => {
  it("rejects an answer already said, under any spelling", () => {
    const key = keyFor("type", { type: "psychic" });
    expect(play(key, ["Mr. Mime", "mr mime", "mrmime", "Mr Mme"]).map((r) => r.status)).toEqual([
      "accepted",
      "duplicate",
      "duplicate",
      "duplicate",
    ]);
  });

  it("collapses a regional form into its species when both qualify", () => {
    // Rattata and Alolan Rattata are both Normal-type: only one claim allowed.
    const key = keyFor("type", { type: "normal" });
    expect(play(key, ["Rattata", "Alolan Rattata"]).map((r) => r.status)).toEqual(["accepted", "duplicate"]);
  });

  it("counts a regional form separately when only the form qualifies", () => {
    const key = keyFor("type", { type: "ice" });
    expect(key.answers.has("pokemon:vulpix-alola")).toBe(true);
    expect(key.answers.has("pokemon:vulpix")).toBe(false);
    // Saying the species name gets credit for the qualifying form.
    expect(play(key, ["Vulpix", "Alolan Vulpix"])).toEqual([
      { status: "accepted", name: "Alolan Vulpix" },
      { status: "duplicate", name: "Alolan Vulpix" },
    ]);
  });

  it("does not credit a form that doesn't qualify", () => {
    const key = keyFor("type", { type: "fire" });
    expect(play(key, ["Alolan Vulpix"])[0]).toEqual({ status: "wrong", name: "Alolan Vulpix" });
    expect(play(key, ["Vulpix"])[0]).toEqual({ status: "accepted", name: "Vulpix" });
  });
});
