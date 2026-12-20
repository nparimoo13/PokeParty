/**
 * Canonical comparison key: lowercase ASCII letters and digits only.
 *   "Mr. Mime" → "mrmime", "Farfetch’d" → "farfetchd", "Flabébé" → "flabebe",
 *   "Nidoran♀" → "nidoranf", "Type: Null" → "typenull", "Poké Ball" → "pokeball"
 */
export function normalize(input: string): string {
  return input
    .replace(/♀/g, "f")
    .replace(/♂/g, "m")
    .replace(/&/g, "and")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}
