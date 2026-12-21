/**
 * Party mascots: one distinct Pokémon per seat so friends can shout “that’s my guy”.
 * Auto-assigned in this order on join; anyone can swap in the lobby while their pick is free.
 * Twelve options for an eight-player room, so late joiners still have a silhouette that isn’t taken.
 */
export const MASCOTS = [
  { id: "magikarp", dex: 129, name: "Magikarp", fallback: "🐟" },
  { id: "pikachu", dex: 25, name: "Pikachu", fallback: "⚡" },
  { id: "charmander", dex: 4, name: "Charmander", fallback: "🔥" },
  { id: "squirtle", dex: 7, name: "Squirtle", fallback: "💧" },
  { id: "bulbasaur", dex: 1, name: "Bulbasaur", fallback: "🌱" },
  { id: "eevee", dex: 133, name: "Eevee", fallback: "🦊" },
  { id: "jigglypuff", dex: 39, name: "Jigglypuff", fallback: "🎤" },
  { id: "gengar", dex: 94, name: "Gengar", fallback: "👻" },
  { id: "psyduck", dex: 54, name: "Psyduck", fallback: "🦆" },
  { id: "snorlax", dex: 143, name: "Snorlax", fallback: "😴" },
  { id: "mudkip", dex: 258, name: "Mudkip", fallback: "🌊" },
  { id: "karp-gold", dex: 129, name: "Shiny Magikarp", shiny: true, fallback: "✨" },
] as const;

export type MascotId = (typeof MASCOTS)[number]["id"];
export type Mascot = (typeof MASCOTS)[number];

export const isMascotId = (v: unknown): v is MascotId => typeof v === "string" && MASCOTS.some((m) => m.id === v);

export function mascotById(id: string | null | undefined): Mascot {
  return MASCOTS.find((m) => m.id === id) ?? MASCOTS[0];
}

/** First unused mascot, preferring `wanted` when it is still free. */
export function claimMascot(taken: readonly string[], wanted?: string | null): MascotId {
  if (wanted && isMascotId(wanted) && !taken.includes(wanted)) return wanted;
  return MASCOTS.find((m) => !taken.includes(m.id))?.id ?? MASCOTS[0].id;
}
