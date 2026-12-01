import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

export function registerHttpCaching(app: FastifyInstance): void {
  app.addHook('onSend', async (request, reply, payload) => {
    if (!request.url.startsWith('/api/')) {
      return payload;
    }

    const route = request.routeOptions.url;

    const isBearRoute = route === '/api/bears' || route === '/api/bears/:id';

    const isCommentRoute = route === '/api/bears/:id/comments';

    if (
      request.method !== 'GET' ||
      reply.statusCode !== 200 ||
      (!isBearRoute && !isCommentRoute) ||
      typeof payload !== 'string'
    ) {
      void reply.header('Cache-Control', 'private, no-store');
      return payload;
    }

    if (isBearRoute) {
      void reply.header(
        'Cache-Control',
        'public, max-age=60, stale-while-revalidate=300'
      );
    } else {
      void reply.header('Cache-Control', 'private, no-cache');
    }

    const etag = `"${createHash('sha256').update(payload).digest('hex')}"`;

    void reply.header('ETag', etag);

    const ifNoneMatch = request.headers['if-none-match'];

    const matches = ifNoneMatch?.split(',').some((tag) => {
      const normalizedTag = tag.trim().replace(/^W\//, '');

      return normalizedTag === etag || normalizedTag === '*';
    });

    if (matches === true) {
      void reply.code(304);
      return null;
    }

    return payload;
  });
}
