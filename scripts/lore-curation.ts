/**
 * Hand-curated main-series layer applied on top of Bulbapedia category pulls.
 *
 * Bulbapedia categories tell us *who* is a Gym Leader / Professor / etc. (including
 * anime, manga and spin-off characters), but not which region a character belongs to.
 * These tables supply region tags and mark main-series characters as `core` (common
 * answers). Everything else from the category is still accepted, just scored as rarer.
 * build-lore.ts warns if a curated name is missing from its Bulbapedia category.
 */

export type RegionMap = Record<string, string[]>;

export const GYM_LEADERS: RegionMap = {
  kanto: ["Brock", "Misty", "Lt. Surge", "Erika", "Koga", "Sabrina", "Janine", "Blaine", "Giovanni", "Blue"],
  johto: ["Falkner", "Bugsy", "Whitney", "Morty", "Chuck", "Jasmine", "Pryce", "Clair"],
  hoenn: ["Roxanne", "Brawly", "Wattson", "Flannery", "Norman", "Winona", "Tate and Liza", "Wallace", "Juan"],
  sinnoh: ["Roark", "Gardenia", "Maylene", "Crasher Wake", "Fantina", "Byron", "Candice", "Volkner"],
  unova: [
    "Cilan", "Chili", "Cress", "Lenora", "Burgh", "Elesa", "Clay", "Skyla", "Brycen",
    "Drayden", "Iris", "Cheren", "Roxie", "Marlon",
  ],
  kalos: ["Viola", "Grant", "Korrina", "Ramos", "Clemont", "Valerie", "Olympia", "Wulfric"],
  galar: ["Milo", "Nessa", "Kabu", "Bea", "Allister", "Opal", "Gordie", "Melony", "Piers", "Raihan", "Bede", "Marnie"],
  paldea: ["Katy", "Brassius", "Iono", "Kofu", "Larry", "Ryme", "Tulip", "Grusha"],
};

export const ELITE_FOUR: RegionMap = {
  kanto: ["Lorelei", "Bruno", "Agatha", "Lance"],
  johto: ["Will", "Koga", "Bruno", "Karen"],
  hoenn: ["Sidney", "Phoebe", "Glacia", "Drake"],
  sinnoh: ["Aaron", "Bertha", "Flint", "Lucian"],
  unova: ["Shauntal", "Grimsley", "Caitlin", "Marshal"],
  kalos: ["Malva", "Siebold", "Wikstrom", "Drasna"],
  alola: ["Hala", "Olivia", "Acerola", "Kahili", "Molayne"],
  paldea: ["Rika", "Poppy", "Larry", "Hassel", "Crispin", "Amarys", "Lacey", "Drayton"],
};

export const CHAMPIONS: RegionMap = {
  kanto: ["Blue", "Lance"],
  johto: ["Lance"],
  hoenn: ["Steven Stone", "Wallace"],
  sinnoh: ["Cynthia"],
  unova: ["Alder", "Iris"],
  kalos: ["Diantha"],
  alola: ["Kukui"],
  galar: ["Leon"],
  paldea: ["Geeta", "Nemona", "Kieran"],
};

export const PROFESSORS: RegionMap = {
  kanto: ["Professor Oak"],
  johto: ["Professor Elm"],
  hoenn: ["Professor Birch"],
  sinnoh: ["Professor Rowan"],
  unova: ["Professor Juniper", "Cedric Juniper"],
  kalos: ["Professor Sycamore"],
  alola: ["Professor Kukui", "Professor Burnet"],
  galar: ["Professor Magnolia", "Sonia"],
  hisui: ["Professor Laventon"],
  paldea: ["Professor Sada", "Professor Turo"],
};

export const VILLAIN_LEADERS: RegionMap = {
  kanto: ["Giovanni"],
  hoenn: ["Maxie", "Archie"],
  sinnoh: ["Cyrus"],
  unova: ["Ghetsis", "N", "Colress"],
  kalos: ["Lysandre"],
  alola: ["Guzma"],
  galar: ["Piers"],
  paldea: ["Penny"],
};

export const FRONTIER_BRAINS: RegionMap = {
  hoenn: ["Noland", "Greta", "Tucker", "Lucy", "Spenser", "Brandon", "Anabel"],
  sinnoh: ["Palmer", "Thorton", "Dahlia", "Darach", "Argenta"],
};

export const CORE_TEAMS: RegionMap = {
  kanto: ["Team Rocket"],
  hoenn: ["Team Magma", "Team Aqua"],
  sinnoh: ["Team Galactic"],
  unova: ["Team Plasma"],
  kalos: ["Team Flare"],
  alola: ["Team Skull", "Team Rainbow Rocket"],
  galar: ["Team Yell"],
  paldea: ["Team Star"],
};

export const CORE_REGIONS = [
  "Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea", "Hisui",
  "Kitakami", "Sevii Islands", "Orre", "Crown Tundra", "Isle of Armor",
];

/** Extra accepted spellings, keyed by canonical name. Prefix-stripping is automatic. */
export const EXTRA_ALIASES: Record<string, string[]> = {
  "Lt. Surge": ["Surge", "Lieutenant Surge"],
  "Crasher Wake": ["Wake"],
  "Tate and Liza": ["Tate", "Liza", "Tate & Liza", "Liza and Tate"],
  "Steven Stone": ["Steven"],
  Blue: ["Green", "Gary"],
  "Professor Oak": ["Samuel Oak"],
  "Professor Juniper": ["Aurea Juniper"],
  "Cedric Juniper": ["Professor Cedric Juniper", "Cedric"],
  "Professor Kukui": ["Kukui"],
  Kukui: ["Professor Kukui"],
  Sonia: ["Professor Sonia"],
  N: ["Natural Harmonia Gropius"],
  "Team Rainbow Rocket": ["Rainbow Rocket"],
};

export const LOCATION_REGIONS = [
  "kanto", "johto", "hoenn", "sinnoh", "unova", "kalos", "alola", "galar", "paldea", "hisui",
];
