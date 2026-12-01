import { Client } from 'pg';

import { buildApp } from './app.js';
import { env } from './config/env.js';

import { getBearListCache, wikipediaCache } from './cache/bears-cache.js';

const app = buildApp();

const listener = new Client({
  connectionString: env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
});

app.addHook('onReady', async () => {
  listener.on('notification', (message) => {
    if (message.channel === 'bears_changed') {
      getBearListCache(app.repos.bears).invalidate();
      wikipediaCache.invalidate();

      app.log.info('Bear caches invalidated');
    }
  });

  listener.on('error', (error) => {
    app.log.error(error, 'Cache listener failed');
  });

  try {
    await listener.connect();
    await listener.query('LISTEN bears_changed');
  } catch (error) {
    app.log.error(error, 'Could not start cache listener');
  }
});

app.addHook('onClose', async () => {
  await listener.end();
});

await app.listen({
  port: Number(process.env.PORT ?? 3000),
  host: '0.0.0.0',
});
