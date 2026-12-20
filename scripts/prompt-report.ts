/**
 * Exercise every prompt template in isolation and print how it behaves under a few
 * generation filters: success rate, answer-count range, and a sample prompt.
 *
 *   npm run prompts:report
 *   npm run prompts:report -- --judge "Name a Fire-type Pokémon" charzard vulpix
 */
import type { GenRange } from "../src/shared/categories";
import { getDataset } from "../src/engine/dataset";
import { judgeAnswer } from "../src/engine/matcher";
import { generatePrompt, instantiate } from "../src/engine/prompts/generate";
import { TEMPLATES } from "../src/engine/prompts/templates";
import { mulberry32 } from "../src/engine/random";

const ds = getDataset();
const RANGES: [string, GenRange][] = [
  ["all", { min: 1, max: 9 }],
  ["1-4", { min: 1, max: 4 }],
  ["gen1", { min: 1, max: 1 }],
  ["5-9", { min: 5, max: 9 }],
];
const TRIES = 40;

const pad = (s: string | number, n: number) => String(s).padEnd(n);

console.log(`${TEMPLATES.length} templates\n`);
console.log(pad("template", 20) + RANGES.map(([l]) => pad(l, 16)).join("") + "sample (all gens)");
for (const t of TEMPLATES) {
  const cells: string[] = [];
  let sample = "";
  for (const [label, gens] of RANGES) {
    const rng = mulberry32(42);
    const sizes: number[] = [];
    for (let i = 0; i < TRIES; i++) {
      const p = instantiate(t, { ds, gens, rng });
      if (p) {
        sizes.push(p.key.answers.size);
        if (label === "all" && !sample) sample = `${p.text} [${p.key.answers.size}]`;
      }
    }
    cells.push(
      pad(sizes.length ? `${Math.round((100 * sizes.length) / TRIES)}% ${Math.min(...sizes)}-${Math.max(...sizes)}` : "—", 16),
    );
  }
  console.log(pad(t.id, 20) + cells.join("") + sample);
}

const judgeIdx = process.argv.indexOf("--judge");
if (judgeIdx > 0) {
  const [want, ...inputs] = process.argv.slice(judgeIdx + 1);
  const rng = mulberry32(1);
  let prompt = null;
  for (let i = 0; i < 5000 && prompt?.text !== want; i++) prompt = generatePrompt(ds, { gens: { min: 1, max: 9 }, rng });
  if (prompt?.text !== want) {
    console.log(`\nCould not generate "${want}"`);
  } else {
    console.log(`\n${prompt.text} (${prompt.key.answers.size} answers)`);
    const used = new Set<string>();
    for (const input of inputs) {
      const v = judgeAnswer(ds, prompt.key, input, used);
      if (v.status === "accepted") used.add(v.entity.id);
      console.log(`  ${pad(input, 18)} → ${v.status}${"entity" in v ? ` (${v.entity.name})` : ""}`);
    }
  }
}
