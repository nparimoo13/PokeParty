import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const CACHE_DIR = path.resolve(process.cwd(), ".cache");
const USER_AGENT = "PokeParty-data-build/0.1 (non-commercial fan project; build-time only)";

type Throttle = { minIntervalMs: number; last: number; chain: Promise<void> };
const throttles = new Map<string, Throttle>();

/** Serialises requests per host and keeps at least `minIntervalMs` between them. */
function throttled<T>(host: string, minIntervalMs: number, fn: () => Promise<T>): Promise<T> {
  let t = throttles.get(host);
  if (!t) {
    t = { minIntervalMs, last: 0, chain: Promise.resolve() };
    throttles.set(host, t);
  }
  const state = t;
  const run = state.chain.then(async () => {
    const wait = state.last + state.minIntervalMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    state.last = Date.now();
    return fn();
  });
  state.chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function cachePath(namespace: string, key: string) {
  const hash = createHash("sha1").update(key).digest("hex").slice(0, 16);
  return path.join(CACHE_DIR, namespace, `${hash}.json`);
}

export type FetchOptions = {
  namespace: string;
  minIntervalMs?: number;
  retries?: number;
  init?: RequestInit;
};

/**
 * Fetch JSON once and cache it on disk under `.cache/<namespace>`.
 * Re-running the build is free; delete `.cache` to force a refresh.
 */
export async function cachedJson<T>(url: string, opts: FetchOptions): Promise<T> {
  const key = url + (opts.init?.body ? `|${String(opts.init.body)}` : "");
  const file = cachePath(opts.namespace, key);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as T;

  const host = new URL(url).host;
  const retries = opts.retries ?? 4;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const json = await throttled(host, opts.minIntervalMs ?? 500, async () => {
        const res = await fetch(url, {
          ...opts.init,
          headers: { "user-agent": USER_AGENT, ...(opts.init?.headers ?? {}) },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
        return (await res.json()) as T;
      });
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(json));
      return json;
    } catch (err) {
      lastErr = err;
      const backoff = 1000 * 2 ** attempt;
      console.warn(`  retry ${attempt + 1}/${retries} in ${backoff}ms: ${(err as Error).message}`);
      await new Promise((r) => setTimeout(r, backoff));
    }
  }
  throw lastErr;
}

export function writeJson(relPath: string, data: unknown) {
  const file = path.resolve(process.cwd(), relPath);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 0) + "\n");
  const kb = (Buffer.byteLength(JSON.stringify(data)) / 1024).toFixed(1);
  console.log(`  wrote ${relPath} (${kb} KB)`);
}
