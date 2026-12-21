import type { CategoryId, DifficultyId, GenRange } from "../../shared/categories";
import type { Dataset, Domain } from "../dataset";

export type PromptContext = {
  ds: Dataset;
  gens: GenRange;
  /** Uniform [0, 1). Injected so tests can seed it. */
  rng: () => number;
};

/**
 * A prompt template turns random parameters into a question plus its answer key.
 * `generateParams` may return null when no parameters fit the current settings
 * (e.g. no ability has enough holders inside a narrow generation filter).
 */
export type PromptTemplate<P> = {
  id: string;
  category: CategoryId;
  domain: Domain;
  /**
   * How hard this prompt is. Easy appears at every setting; Party is the default night-in set;
   * Hard (Pokédex Complete) is the Smogon-style stuff.
   */
  difficulty: DifficultyId;
  /** Prompts whose distinct answers (after the generation filter) fall below this are skipped. */
  minAnswers: number;
  text: (params: P, ctx: PromptContext) => string;
  generateParams: (ctx: PromptContext) => P | null;
  /** Ids of every entity that satisfies the prompt within `ctx.gens`. Never sent to clients. */
  validAnswers: (params: P, ctx: PromptContext) => Iterable<string>;
};

/** Identity helper that keeps each template's params type checked. Untagged templates are Party. */
export function defineTemplate<P>(t: Omit<PromptTemplate<P>, "difficulty"> & { difficulty?: DifficultyId }): PromptTemplate<P> {
  return { difficulty: "party", ...t };
}
