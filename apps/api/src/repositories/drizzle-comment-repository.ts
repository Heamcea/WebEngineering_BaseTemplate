import { eq, and, asc, gt, sql } from 'drizzle-orm';

import { db } from '../db/db.js';
import {
  comments,
  commentEvents,
  bears,
  jobs,
  idempotencyKeys,
} from '../db/schema.js';

import {
  Comment,
  type CommentData,
  type NewCommentData,
} from '../schemas/comment.js';

import {
  CommentEvent,
  type CommentEventData,
} from '../schemas/comment-event.js';

import { publishCommentEvent } from '../events/comment-event-bus.js';

import type {
  CommentRepository,
  CommentIdempotency,
} from './comment-repository.js';

import { NotFoundError, UnprocessableEntityError } from '../errors.js';

export class DrizzleCommentRepository implements CommentRepository {
  async listByBear(bearId: string): Promise<CommentData[]> {
    const rows = await db
      .select()
      .from(comments)
      .where(eq(comments.bearId, bearId));

    return rows.map((row) =>
      Comment.parse({
        id: row.id,
        bearId: row.bearId,
        author: row.author,
        text: row.text,
        authorId: row.authorId,
        createdAt: row.createdAt.toISOString(),
      })
    );
  }

  async findById(id: string): Promise<CommentData | undefined> {
    const [row] = await db
      .select()
      .from(comments)
      .where(eq(comments.id, id))
      .limit(1);

    if (row === undefined) {
      return undefined;
    }

    return Comment.parse({
      id: row.id,
      bearId: row.bearId,
      author: row.author,
      authorId: row.authorId,
      text: row.text,
      createdAt: row.createdAt.toISOString(),
    });
  }

  async create(
    bearId: string,
    input: NewCommentData,
    authorId: string,
    idempotency?: CommentIdempotency
  ): Promise<CommentData> {
    const result = await db.transaction(async (tx) => {
      // Idempotency-Key reservieren
      if (idempotency !== undefined) {
        const [reserved] = await tx
          .insert(idempotencyKeys)
          .values({
            userId: authorId,
            key: idempotency.key,
            fingerprint: idempotency.fingerprint,
          })
          .onConflictDoNothing({
            target: [idempotencyKeys.userId, idempotencyKeys.key],
          })
          .returning({
            key: idempotencyKeys.key,
          });

        // Key existiert bereits
        if (reserved === undefined) {
          const [existing] = await tx
            .select()
            .from(idempotencyKeys)
            .where(
              and(
                eq(idempotencyKeys.userId, authorId),
                eq(idempotencyKeys.key, idempotency.key)
              )
            )
            .limit(1);

          if (existing === undefined) {
            throw new Error('Idempotency key not found');
          }

          if (existing.fingerprint !== idempotency.fingerprint) {
            throw new UnprocessableEntityError(
              'Idempotency key was already used with a different request'
            );
          }

          if (existing.responseStatus !== 201) {
            throw new Error('Stored response is invalid');
          }

          return {
            comment: Comment.parse(existing.responseBody),
            event: undefined,
          };
        }
      }

      // Event-Zähler erhöhen
      const [bear] = await tx
        .update(bears)
        .set({
          eventSeq: sql`${bears.eventSeq} + 1`,
        })
        .where(eq(bears.id, bearId))
        .returning({
          seq: bears.eventSeq,
        });

      if (bear === undefined) {
        throw new NotFoundError('Bear not found');
      }

      // Kommentar erstellen
      const [row] = await tx
        .insert(comments)
        .values({
          bearId,
          author: input.author,
          authorId,
          text: input.text,
          moderationStatus: 'pending',
        })
        .returning();

      const comment = Comment.parse({
        id: row.id,
        bearId: row.bearId,
        author: row.author,
        authorId: row.authorId,
        text: row.text,
        createdAt: row.createdAt.toISOString(),
      });

      // SSE-Event speichern
      await tx.insert(commentEvents).values({
        bearId,
        seq: bear.seq,
        type: 'comment.created',
        payload: comment,
      });

      // Moderation-Job erstellen
      await tx.insert(jobs).values({
        type: 'moderate-comment',
        payload: {
          commentId: comment.id,
        },
      });

      // Erfolgreiche Response speichern
      if (idempotency !== undefined) {
        await tx
          .update(idempotencyKeys)
          .set({
            responseStatus: 201,
            responseBody: comment,
          })
          .where(
            and(
              eq(idempotencyKeys.userId, authorId),
              eq(idempotencyKeys.key, idempotency.key)
            )
          );
      }

      return {
        comment,
        event: {
          bearId,
          seq: bear.seq,
          type: 'comment.created' as const,
          data: comment,
        },
      };
    });

    // Nur bei einem tatsächlich neuen Kommentar
    if (result.event !== undefined) {
      publishCommentEvent(result.event);
    }

    return result.comment;
  }

  async delete(commentId: string): Promise<boolean> {
    const event = await db.transaction(async (tx) => {
      const [comment] = await tx
        .select()
        .from(comments)
        .where(eq(comments.id, commentId))
        .limit(1);

      if (comment === undefined) {
        return undefined;
      }

      // Sperrt den Bären für konkurrierende Schreibvorgänge
      const [bear] = await tx
        .select()
        .from(bears)
        .where(eq(bears.id, comment.bearId))
        .for('update');

      if (bear === undefined) {
        return undefined;
      }

      const [deleted] = await tx
        .delete(comments)
        .where(eq(comments.id, commentId))
        .returning();

      if (deleted === undefined) {
        return undefined;
      }

      const [updatedBear] = await tx
        .update(bears)
        .set({
          eventSeq: sql`${bears.eventSeq} + 1`,
        })
        .where(eq(bears.id, comment.bearId))
        .returning({
          seq: bears.eventSeq,
        });

      const data = {
        id: deleted.id,
      };

      await tx.insert(commentEvents).values({
        bearId: comment.bearId,
        seq: updatedBear.seq,
        type: 'comment.deleted',
        payload: data,
      });

      return {
        bearId: comment.bearId,
        seq: updatedBear.seq,
        type: 'comment.deleted' as const,
        data,
      };
    });

    if (event === undefined) {
      return false;
    }

    publishCommentEvent(event);

    return true;
  }

  async listEventsSince(
    bearId: string,
    lastSeen: number
  ): Promise<CommentEventData[]> {
    const rows = await db
      .select()
      .from(commentEvents)
      .where(
        and(eq(commentEvents.bearId, bearId), gt(commentEvents.seq, lastSeen))
      )
      .orderBy(asc(commentEvents.seq));

    return rows.map((row) =>
      CommentEvent.parse({
        bearId: row.bearId,
        seq: row.seq,
        type: row.type,
        data: row.payload,
      })
    );
  }
}
