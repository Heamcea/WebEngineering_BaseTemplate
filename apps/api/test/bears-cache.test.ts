import { describe, expect, it, vi } from 'vitest';

import { fetchBearWikitext } from '../src/upstream/wikipedia.js';
import { fetchBearsFromWikipedia } from '../src/services/bear-service.js';
import { wikipediaCache } from '../src/cache/bears-cache.js';

vi.mock('../src/upstream/wikipedia.js', () => ({
  fetchBearWikitext: vi.fn(),
  fetchImageUrl: vi.fn(),
}));

describe('Wikipedia cache', () => {
  it('coalesces 50 concurrent cold requests into one upstream load', async () => {
    wikipediaCache.invalidate();

    vi.mocked(fetchBearWikitext).mockResolvedValue(
      '{{Species table/row\n' +
        '|name=[[Brown bear]]\n' +
        '|binomial=U. arctos\n' +
        '|range=Europe\n' +
        '|range-image=\n'
    );

    const results = await Promise.all(
      Array.from({ length: 50 }, fetchBearsFromWikipedia)
    );

    expect(fetchBearWikitext).toHaveBeenCalledTimes(1);
    expect(results).toHaveLength(50);
    expect(results[0]).toHaveLength(1);
    expect(wikipediaCache.stats.loads).toBe(1);

    console.log(wikipediaCache.stats);
  });
});