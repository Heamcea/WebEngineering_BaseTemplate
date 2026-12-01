import { LRUCache } from 'lru-cache';

import type { Bear } from '../schemas/bear.js';
import type { BearRepository } from '../repositories/bear-repository.js';

export class BearsCache {
  private readonly cache = new LRUCache<string, Bear[]>({
    max: 500,
    ttl: 60_000,
  });

  private readonly inflight = new Map<string, Promise<Bear[]>>();

  private generation = 0;

  readonly stats = {
    hits: 0,
    misses: 0,
    loads: 0,
  };

  async getOrLoad(key: string, load: () => Promise<Bear[]>): Promise<Bear[]> {
    const hit = this.cache.get(key);

    if (hit !== undefined) {
      this.stats.hits++;
      return hit;
    }

    this.stats.misses++;

    const running = this.inflight.get(key);

    if (running !== undefined) {
      return await running;
    }

    this.stats.loads++;

    const generation = this.generation;

    const promise = Promise.resolve()
      .then(load)
      .then((value) => {
        if (generation === this.generation) {
          this.cache.set(key, value);
        }

        return value;
      })
      .finally(() => {
        if (generation === this.generation) {
          this.inflight.delete(key);
        }
      });

    this.inflight.set(key, promise);

    return await promise;
  }

  invalidate(): void {
    this.generation++;
    this.cache.clear();
    this.inflight.clear();
  }
}

export const wikipediaCache = new BearsCache();

const repositoryCaches = new WeakMap<BearRepository, BearsCache>();

export function getBearListCache(repository: BearRepository): BearsCache {
  let cache = repositoryCaches.get(repository);

  if (cache === undefined) {
    cache = new BearsCache();
    repositoryCaches.set(repository, cache);
  }

  return cache;
}
