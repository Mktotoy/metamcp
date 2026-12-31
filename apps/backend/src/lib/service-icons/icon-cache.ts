import { fetchIcon, type IconSource } from "./fetch-icon";

const FOUND_TTL_MS = 24 * 60 * 60 * 1000;
const MISSING_TTL_MS = 60 * 60 * 1000;
const MAX_ENTRIES = 300;
const MAX_PARALLEL = 4;

interface Cached {
  at: number;
  icon: string | null;
}

/**
 * Icons already fetched, in memory. A page never waits for a slow site: it
 * gets what is known, with `pending` while the rest is being fetched, and asks
 * again.
 */
export class IconCache {
  private readonly cached = new Map<string, Cached>();
  /** Waiting for a turn, and the keys waiting or being fetched. */
  private readonly queue: { key: string; sources: readonly IconSource[] }[] =
    [];
  private readonly asked = new Set<string>();
  private running = 0;

  constructor(private readonly fetch: typeof fetchIcon = fetchIcon) {}

  read(wanted: ReadonlyMap<string, readonly IconSource[]>): {
    icons: Record<string, string>;
    pending: boolean;
  } {
    const icons: Record<string, string> = {};
    let pending = false;
    for (const [id, sources] of wanted) {
      if (sources.length === 0) continue;
      const key = JSON.stringify(sources);
      const hit = this.cached.get(key);
      // A stale icon stays on screen while its replacement is fetched.
      if (hit?.icon) icons[id] = hit.icon;
      const ttl = hit?.icon ? FOUND_TTL_MS : MISSING_TTL_MS;
      if (hit && Date.now() - hit.at < ttl) continue;
      if (!hit) pending = true;
      if (this.asked.has(key)) continue;
      this.asked.add(key);
      this.queue.push({ key, sources });
    }
    this.run();
    return { icons, pending };
  }

  private run(): void {
    while (this.running < MAX_PARALLEL) {
      const next = this.queue.shift();
      if (!next) return;
      this.running += 1;
      void this.fetch(next.sources)
        .catch(() => null)
        .then((icon) => {
          this.remember(next.key, icon);
          this.asked.delete(next.key);
          this.running -= 1;
          this.run();
        });
    }
  }

  private remember(key: string, icon: string | null): void {
    // Re-inserted last, so the first key is always the oldest.
    const previous = this.cached.get(key);
    this.cached.delete(key);
    this.cached.set(key, {
      at: Date.now(),
      icon: icon ?? previous?.icon ?? null,
    });
    if (this.cached.size > MAX_ENTRIES) {
      const [oldest] = this.cached.keys();
      if (oldest !== undefined) this.cached.delete(oldest);
    }
  }
}

export const iconCache = new IconCache();
