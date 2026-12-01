import { eq, and, asc, gt, sql } from 'drizzle-orm';

import { db } from '../db/db.js';
import { comments, commentEvents, bears, jobs } from '../db/schema.js';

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
import type { CommentRepository } from './comment-repository.js';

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
    authorId: string
  ): Promise<CommentData> {
    const event = await db.transaction(async (tx) => {
      const [bear] = await tx
        .update(bears)
        .set({
          eventSeq: sql`${bears.eventSeq} + 1`,
        })
        .where(eq(bears.id, bearId))
        .returning({
          seq: bears.eventSeq,
        });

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

      await tx.insert(commentEvents).values({
        bearId,
        seq: bear.seq,
        type: 'comment.created',
        payload: comment,
      });

      await tx.insert(jobs).values({
        type: 'moderate-comment',
        payload: {
          commentId: comment.id,
        },
      });

      return {
        bearId,
        seq: bear.seq,
        type: 'comment.created' as const,
        data: comment,
      };
    });

    publishCommentEvent(event);

    return event.data;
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
