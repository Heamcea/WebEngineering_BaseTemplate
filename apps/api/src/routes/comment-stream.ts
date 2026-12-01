import type { ServerResponse } from 'node:http';
import type {
  FastifyInstance,
  FastifyPluginAsync,
  FastifyRequest,
  FastifyReply,
} from 'fastify';
import { z } from 'zod';

import { BearId } from '../schemas/bear.js';
import type { CommentEventData } from '../schemas/comment-event.js';
import { commentEventBus } from '../events/comment-event-bus.js';
import { getBearById } from '../services/bear-service.js';
import { NotFoundError } from '../errors.js';

interface StreamParams {
  id: string;
}

interface StreamQuery {
  lastEventId?: string;
}

export const commentStreamRoutes: FastifyPluginAsync = async (
  app: FastifyInstance
) => {
  const activeStreams = new Set<ServerResponse>();

  app.addHook('preClose', (done: () => void) => {
    for (const stream of activeStreams) {
      stream.destroy();
    }

    done();
  });

  app.get<{
    Params: StreamParams;
    Querystring: StreamQuery;
  }>(
    '/api/bears/:id/comments/stream',
    {
      schema: {
        params: z.object({
          id: BearId,
        }),
        querystring: z.object({
          lastEventId: z.string().optional(),
        }),
      },
    },
    async (
      request: FastifyRequest<{
        Params: StreamParams;
        Querystring: StreamQuery;
      }>,
      reply: FastifyReply
    ) => {
      const bearId = request.params.id;

      const bear = await getBearById(app.repos.bears, bearId);

      if (bear === undefined) {
        throw new NotFoundError('Bear not found');
      }

      const header = request.headers['last-event-id'];

      const lastSeen =
        typeof header === 'string'
          ? Number(header)
          : Number(request.query.lastEventId ?? 0);

      let sent =
        Number.isSafeInteger(lastSeen) &&
        lastSeen >= 0 &&
        lastSeen <= 2147483647
          ? lastSeen
          : 0;

      let draining = false;
      let pending = false;

      // Fastify überlässt uns die HTTP-Verbindung
      void reply.hijack();

      const res = reply.raw;
      for (const [name, value] of Object.entries(reply.getHeaders())) {
        if (value !== undefined) {
          res.setHeader(name, value);
        }
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
        'X-Request-Id': request.id,
      });

      activeStreams.add(res);

      function write(frame: string): void {
        if (res.destroyed || res.writableEnded) {
          return;
        }

        const ok = res.write(frame);

        // Langsame Clients nicht unbegrenzt puffern
        if (!ok && res.writableLength > 1_048_576) {
          res.destroy();
        }
      }

      function send(event: CommentEventData): void {
        if (event.seq <= sent) {
          return;
        }

        write(
          `id: ${event.seq}\n` +
            `event: ${event.type}\n` +
            `data: ${JSON.stringify(event.data)}\n\n`
        );

        sent = event.seq;
      }

      // Fehlende Events in der richtigen Reihenfolge nachladen
      async function drain(): Promise<void> {
        pending = true;

        if (draining) {
          return;
        }

        draining = true;

        try {
          while (pending && !res.destroyed && !res.writableEnded) {
            pending = false;

            const events = await app.repos.comments.listEventsSince(
              bearId,
              sent
            );

            for (const event of events) {
              send(event);
            }
          }
        } catch (error: unknown) {
          request.log.error({ err: error }, 'Could not load comment events');

          res.destroy();
        } finally {
          draining = false;
        }
      }

      function onEvent(event: CommentEventData): void {
        if (event.bearId === bearId) {
          void drain();
        }
      }

      commentEventBus.on('comment', onEvent);

      // Heartbeat alle 15 Sekunden
      const heartbeat = setInterval(() => {
        write(': ping\n\n');
      }, 15_000);

      // Beim Verbindungsabbruch aufräumen
      res.once('close', () => {
        clearInterval(heartbeat);
        commentEventBus.off('comment', onEvent);
        activeStreams.delete(res);
      });

      write('retry: 3000\n\n');

      void drain();
    }
  );
};
