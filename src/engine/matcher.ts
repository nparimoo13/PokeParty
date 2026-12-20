import type { Dataset, Domain, Entity } from "./dataset";
import { editDistance, typoBudget } from "./fuzzy";
import { normalize } from "./normalize";

/**
 * The server-side view of a prompt's answer key.
 *  - `qualifiers`: every entity that satisfies the prompt (species *and* regional forms).
 *  - `answers`: the distinct answers players can claim. A regional form only counts as its
 *    own answer when its base species doesn't qualify; otherwise it collapses into the species,
 *    so "Rattata" and "Alolan Rattata" can't both be claimed on a Normal-type prompt.
 */
export type AnswerKey = {
  domain: Domain;
  qualifiers: Set<string>;
  answers: Set<string>;
};

export function buildAnswerKey(ds: Dataset, domain: Domain, qualifierIds: Iterable<string>): AnswerKey {
  const qualifiers = new Set(qualifierIds);
  const answers = new Set<string>();
  for (const id of qualifiers) answers.add(canonicalAnswer(ds, qualifiers, id));
  return { domain, qualifiers, answers };
}

function canonicalAnswer(ds: Dataset, qualifiers: Set<string>, id: string): string {
  const formOf = ds.get(id)?.formOf;
  return formOf && qualifiers.has(formOf) ? formOf : id;
}

export type Verdict =
  | { status: "accepted"; entity: Entity; input: string }
  | { status: "duplicate"; entity: Entity; input: string }
  | { status: "wrong"; entity: Entity; input: string }
  | { status: "unknown"; input: string };

/** Map a resolved entity to the answer it claims on this prompt, or null if it doesn't fit. */
function answerFor(ds: Dataset, key: AnswerKey, entity: Entity, used: ReadonlySet<string>): string | null {
  if (key.qualifiers.has(entity.id)) return canonicalAnswer(ds, key.qualifiers, entity.id);
  // "Vulpix" on an Ice-type prompt means Alolan Vulpix.
  const forms = (entity.forms ?? []).filter((f) => key.answers.has(f));
  return forms.find((f) => !used.has(f)) ?? forms[0] ?? null;
}

const MAX_INPUT = 60;

/**
 * Validate one submission. Exact alias matches always win (so typing a real but wrong
 * answer is never "corrected" into a right one); otherwise the closest names within the
 * typo budget are considered, preferring answers that fit the prompt and are still unclaimed.
 */
export function judgeAnswer(
  ds: Dataset,
  key: AnswerKey,
  rawInput: string,
  used: ReadonlySet<string>,
): Verdict {
  const input = rawInput.trim().slice(0, MAX_INPUT);
  const norm = normalize(input);
  if (!norm) return { status: "unknown", input };

  const index = ds.domainKeys(key.domain);
  let candidates = index.get(norm);
  if (!candidates) {
    const budget = typoBudget(norm.length);
    let best = budget + 1;
    let found: string[] = [];
    if (budget > 0) {
      for (const [k, ids] of index) {
        const d = editDistance(norm, k, budget);
        if (d < best) {
          best = d;
          found = [...ids];
        } else if (d === best && d <= budget) {
          for (const id of ids) if (!found.includes(id)) found.push(id);
        }
      }
    }
    candidates = found;
  }
  if (!candidates.length) return { status: "unknown", input };

  let duplicate: Entity | null = null;
  let wrong: Entity | null = null;
  for (const id of rankByFame(ds, candidates)) {
    const entity = ds.get(id)!;
    const answer = answerFor(ds, key, entity, used);
    if (answer && !used.has(answer)) return { status: "accepted", entity: ds.get(answer)!, input };
    if (answer) duplicate ??= ds.get(answer)!;
    else wrong ??= entity;
  }
  if (duplicate) return { status: "duplicate", entity: duplicate, input };
  return { status: "wrong", entity: wrong!, input };
}

function rankByFame(ds: Dataset, ids: string[]): string[] {
  return [...ids].sort((a, b) => (ds.get(b)?.fame ?? 0) - (ds.get(a)?.fame ?? 0));
}
