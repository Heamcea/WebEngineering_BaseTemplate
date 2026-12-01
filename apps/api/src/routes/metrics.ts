import type { FastifyPluginAsyncZod } from '@fastify/type-provider-zod';

import { getBearListCache, wikipediaCache } from '../cache/bears-cache.js';

export const metricsRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/metrics', async () => {
    return {
      bears: getBearListCache(app.repos.bears).stats,
      wikipedia: wikipediaCache.stats,
    };
  });
};
