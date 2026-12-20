/**
 * Build-time Bulbapedia pull → curated JSON in /data/lore.
 *
 * Reads category listings through the MediaWiki API (cached in `.cache/bulbapedia`,
 * throttled to ~1 req/s), cleans titles, and merges the curated main-series layer from
 * lore-curation.ts. Requires data/pokemon.json (run build-data.ts first).
 *
 * Bulbapedia content is CC BY-NC-SA 2.5 — keep attribution and keep the project non-commercial.
 */
import { readFileSync } from "node:fs";
import type { LoreEntry, LoreFile, PokemonGroupFile, PokemonRecord } from "../src/engine/data-types";
import { normalize } from "../src/engine/normalize";
import { cachedJson, writeJson } from "./lib/fetch-cache";
import {
  CHAMPIONS,
  CORE_REGIONS,
  CORE_TEAMS,
  ELITE_FOUR,
  EXTRA_ALIASES,
  FRONTIER_BRAINS,
  GYM_LEADERS,
  LOCATION_REGIONS,
  PROFESSORS,
  VILLAIN_LEADERS,
  type RegionMap,
} from "./lore-curation";

const API = "https://bulbapedia.bulbagarden.net/w/api.php";
const ATTRIBUTION =
  "Data from Bulbapedia (https://bulbapedia.bulbagarden.net), licensed CC BY-NC-SA 2.5.";

type Member = { ns: number; title: string };
type CMResponse = {
  continue?: { cmcontinue: string };
  query?: { categorymembers: Member[] };
};

async function categoryMembers(category: string, namespace = 0): Promise<string[]> {
  const titles: string[] = [];
  let cont: string | undefined;
  do {
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      list: "categorymembers",
      cmtitle: `Category:${category}`,
      cmlimit: "500",
      cmnamespace: String(namespace),
    });
    if (cont) params.set("cmcontinue", cont);
    const res = await cachedJson<CMResponse>(`${API}?${params}`, {
      namespace: "bulbapedia",
      minIntervalMs: 1000,
    });
    titles.push(...(res.query?.categorymembers ?? []).map((m) => m.title));
    cont = res.continue?.cmcontinue;
  } while (cont);
  if (!titles.length) console.warn(`  ! Category:${category} is empty`);
  return titles;
}

async function categoriesWithPrefix(prefix: string): Promise<string[]> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    list: "allcategories",
    acprefix: prefix,
    aclimit: "500",
  });
  const res = await cachedJson<{ query: { allcategories: { "*": string }[] } }>(`${API}?${params}`, {
    namespace: "bulbapedia",
    minIntervalMs: 1000,
  });
  return res.query.allcategories.map((c) => c["*"]);
}

const GENERIC_PAGES = new Set([
  "Gym Leader", "Pokémon Champion", "Pokémon Professor", "Frontier Brain", "Elite Four",
  "Region", "Pokémon world", "Ultra Beast", "Paradox Pokémon", "Baby Pokémon",
  "First partner Pokémon", "Game mascot", "Legendary Pokémon", "Mythical Pokémon",
]);

/** Character pages: keep base titles and "(game)" pages; drop anime/manga/Masters variants. */
function cleanCharacter(title: string): string | null {
  if (title.includes(":") || title.startsWith("List of") || GENERIC_PAGES.has(title)) return null;
  const m = title.match(/^(.*?) \(([^)]+)\)$/);
  if (!m) return title;
  return m[2] === "game" ? m[1] : null;
}

/** Location pages: strip disambiguators like "Five Island (town)". */
function cleanPlace(title: string): string | null {
  if (title.includes(":") || title.startsWith("List of") || GENERIC_PAGES.has(title)) return null;
  if (/\bTCG\b/.test(title)) return null;
  return title.replace(/ \([^)]+\)$/, "");
}

function autoAliases(name: string): string[] {
  const out = new Set<string>(EXTRA_ALIASES[name] ?? []);
  for (const prefix of ["Professor ", "Prof. ", "Dr. ", "Team ", "The "]) {
    if (name.startsWith(prefix) && name.length > prefix.length + 2) out.add(name.slice(prefix.length));
  }
  if (name.startsWith("Professor ")) out.add(`Prof ${name.slice(10)}`);
  if (name.startsWith("Dr. ")) out.add(`Doctor ${name.slice(4)}`);
  out.delete(name);
  return [...out];
}

function invert(map: RegionMap): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [region, names] of Object.entries(map)) {
    for (const n of names) out.set(n, [...(out.get(n) ?? []), region]);
  }
  return out;
}

function mergeEntries(
  pages: { name: string; page: string }[],
  curated: Map<string, string[]>,
  opts: { label: string; extraRegions?: Map<string, string[]>; coreOverride?: (name: string) => boolean },
): LoreEntry[] {
  const byName = new Map<string, LoreEntry>();
  for (const { name, page } of pages) {
    const key = normalize(name);
    if (byName.has(key)) continue;
    byName.set(key, { name, aliases: [], regions: [], core: false, page });
  }
  for (const [name] of curated) {
    if (!byName.has(normalize(name))) {
      console.warn(`  ! curated ${opts.label} "${name}" not in Bulbapedia category; adding anyway`);
      byName.set(normalize(name), { name, aliases: [], regions: [], core: true, page: name });
    }
  }
  for (const entry of byName.values()) {
    const regions = new Set([
      ...(curated.get(entry.name) ?? []),
      ...(opts.extraRegions?.get(entry.name) ?? []),
    ]);
    entry.regions = [...regions].sort();
    entry.core = curated.has(entry.name) || (opts.coreOverride?.(entry.name) ?? false);
    entry.aliases = autoAliases(entry.name);
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

async function characterFile(
  id: string,
  label: string,
  categories: string[],
  curatedMap: RegionMap,
): Promise<LoreFile> {
  const pages: { name: string; page: string }[] = [];
  for (const c of categories) {
    for (const t of await categoryMembers(c)) {
      const name = cleanCharacter(t);
      if (name) pages.push({ name, page: t });
    }
  }
  const entries = mergeEntries(pages, invert(curatedMap), { label });
  return { id, label, sourceCategories: categories, attribution: ATTRIBUTION, entries };
}

async function main() {
  console.log("Bulbapedia → /data/lore (MediaWiki API, cached in .cache/bulbapedia)");

  const files: LoreFile[] = [];
  files.push(await characterFile("professors", "Pokémon Professors", ["Professors"], PROFESSORS));
  files.push(await characterFile("gym-leaders", "Gym Leaders", ["Gym Leaders"], GYM_LEADERS));
  files.push(await characterFile("elite-four", "Elite Four members", ["Elite Four Trainers"], ELITE_FOUR));
  files.push(await characterFile("champions", "Champions", ["Champions"], CHAMPIONS));
  files.push(
    await characterFile("villain-leaders", "Villainous team leaders", ["Villainous team leaders"], VILLAIN_LEADERS),
  );
  files.push(await characterFile("frontier-brains", "Frontier Brains", ["Frontier Brains"], FRONTIER_BRAINS));

  // Villainous teams come from "Members of <Team>" category names.
  const teamCats = (await categoriesWithPrefix("Members of ")).filter((c) => !/villainous teams/i.test(c));
  const teamPages = teamCats.map((c) => {
    const name = c.replace(/^Members of (the )?/, "");
    return { name, page: `Category:${c}` };
  });
  files.push({
    id: "villain-teams",
    label: "Villainous teams",
    sourceCategories: teamCats,
    attribution: ATTRIBUTION,
    entries: mergeEntries(teamPages, invert(CORE_TEAMS), { label: "team" }),
  });

  // Locations: region tags from "<Region> locations"; anime-only places are not core.
  const regionOf = new Map<string, string[]>();
  for (const r of LOCATION_REGIONS) {
    const cat = `${r.charAt(0).toUpperCase()}${r.slice(1)} locations`;
    for (const t of await categoryMembers(cat)) {
      const name = cleanPlace(t);
      if (name) regionOf.set(name, [...new Set([...(regionOf.get(name) ?? []), r])]);
    }
  }
  const animeOnly = new Set(
    (await categoryMembers("Animated series-exclusive locations")).map((t) => cleanPlace(t) ?? t),
  );
  const isCorePlace = (name: string) => regionOf.has(name) && !animeOnly.has(name);

  const placeFile = async (id: string, label: string, categories: string[]): Promise<LoreFile> => {
    const pages: { name: string; page: string }[] = [];
    for (const c of categories) {
      for (const t of await categoryMembers(c)) {
        const name = cleanPlace(t);
        if (name) pages.push({ name, page: t });
      }
    }
    const entries = mergeEntries(pages, new Map(), {
      label,
      extraRegions: regionOf,
      coreOverride: isCorePlace,
    });
    return { id, label, sourceCategories: categories, attribution: ATTRIBUTION, entries };
  };
  files.push(await placeFile("towns", "Cities and towns", ["Cities", "Towns"]));
  files.push(await placeFile("routes", "Named routes and roads", ["Routes", "Water routes"]));

  const regionPages = (await categoryMembers("Regions"))
    .map((t) => cleanPlace(t))
    .filter((n): n is string => !!n && !/^Pokémon world/.test(n))
    .map((name) => ({ name, page: name }));
  files.push({
    id: "regions",
    label: "Regions",
    sourceCategories: ["Regions"],
    attribution: ATTRIBUTION,
    entries: mergeEntries(regionPages, new Map(CORE_REGIONS.map((r) => [r, []])), { label: "region" }),
  });

  for (const f of files) {
    writeJson(`data/lore/${f.id}.json`, f);
    console.log(`    ${f.entries.length} entries (${f.entries.filter((e) => e.core).length} core)`);
  }

  // Pokémon groupings → species slugs.
  const pokemon = JSON.parse(readFileSync("data/pokemon.json", "utf8")) as PokemonRecord[];
  const slugByName = new Map(pokemon.map((p) => [normalize(p.name), p.slug]));
  const groupDefs = [
    { id: "first-partner", label: "First partner (starter) Pokémon", sourceCategory: "First partner Pokémon" },
    { id: "fossil", label: "Fossil Pokémon", sourceCategory: "Fossil Pokémon" },
    { id: "ultra-beast", label: "Ultra Beasts", sourceCategory: "Ultra Beasts" },
    { id: "paradox", label: "Paradox Pokémon", sourceCategory: "Paradox Pokémon" },
    { id: "legendary", label: "Legendary Pokémon", sourceCategory: "Legendary Pokémon" },
    { id: "mythical", label: "Mythical Pokémon", sourceCategory: "Mythical Pokémon" },
    { id: "baby", label: "Baby Pokémon", sourceCategory: "Baby Pokémon" },
    { id: "mascot", label: "Game mascots", sourceCategory: "Game mascots" },
  ];
  const groups: PokemonGroupFile["groups"] = [];
  for (const g of groupDefs) {
    const species: string[] = [];
    for (const t of await categoryMembers(g.sourceCategory)) {
      const m = t.match(/^(.*) \(Pokémon\)$/);
      if (!m) continue;
      const slug = slugByName.get(normalize(m[1]));
      if (slug) species.push(slug);
      else console.warn(`  ! group ${g.id}: no species for "${m[1]}"`);
    }
    groups.push({ ...g, species });
    console.log(`    group ${g.id}: ${species.length} species`);
  }
  writeJson("data/lore/pokemon-groups.json", { attribution: ATTRIBUTION, groups } satisfies PokemonGroupFile);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
