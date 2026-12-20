import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * How often each answer has been given across all games. Feeds rarity scoring so that
 * answers everyone says drift toward "common". In memory, flushed to a JSON file now and then.
 */
export class UsageStore {
  private counts = new Map<string, number>();
  private dirty = false;

  constructor(private file: string | null = null) {
    if (file && existsSync(file)) {
      try {
        const data = JSON.parse(readFileSync(file, "utf8")) as Record<string, number>;
        this.counts = new Map(Object.entries(data));
      } catch (err) {
        console.warn(`usage: could not read ${file}: ${(err as Error).message}`);
      }
    }
  }

  lookup = (entityId: string) => this.counts.get(entityId) ?? 0;

  record(entityId: string) {
    this.counts.set(entityId, this.lookup(entityId) + 1);
    this.dirty = true;
  }

  flush() {
    if (!this.file || !this.dirty) return;
    try {
      mkdirSync(path.dirname(this.file), { recursive: true });
      writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.counts)));
      this.dirty = false;
    } catch (err) {
      console.warn(`usage: could not write ${this.file}: ${(err as Error).message}`);
    }
  }
}
