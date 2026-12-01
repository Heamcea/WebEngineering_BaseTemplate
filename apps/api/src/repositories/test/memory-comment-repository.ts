import { randomUUID } from 'node:crypto';
import type { CommentEventData } from '../../schemas/comment-event.js';
import { publishCommentEvent } from '../../events/comment-event-bus.js';

import {
  Comment,
  type CommentData,
  type NewCommentData,
} from '../../schemas/comment.js';

import type { CommentRepository } from '.././comment-repository.js';

export class MemoryCommentRepository implements CommentRepository {
  private readonly comments = new Map<string, CommentData>();
  private readonly events: CommentEventData[] = [];
  private readonly sequences = new Map<string, number>();
  async listByBear(bearId: string): Promise<CommentData[]> {
    return Array.from(this.comments.values()).filter(
      (comment) => comment.bearId === bearId
    );
  }

  async create(
    bearId: string,
    input: NewCommentData,
    authorId: string
  ): Promise<CommentData> {
    const comment = Comment.parse({
      id: randomUUID(),
      bearId,
      author: input.author,
      text: input.text,
      authorId,
      createdAt: new Date().toISOString(),
    });

    this.comments.set(comment.id, comment);

    const event: CommentEventData = {
      bearId,
      seq: this.nextSeq(bearId),
      type: 'comment.created',
      data: comment,
    };

    this.events.push(event);
    publishCommentEvent(event);

    return comment;
  }

  async findById(id: string): Promise<CommentData | undefined> {
    return this.comments.get(id);
  }

  async delete(commentId: string): Promise<boolean> {
    const comment = this.comments.get(commentId);

    if (comment === undefined) {
      return false;
    }

    this.comments.delete(commentId);

    const event: CommentEventData = {
      bearId: comment.bearId,
      seq: this.nextSeq(comment.bearId),
      type: 'comment.deleted',
      data: {
        id: commentId,
      },
    };

    this.events.push(event);
    publishCommentEvent(event);

    return true;
  }

  private nextSeq(bearId: string): number {
    const seq = (this.sequences.get(bearId) ?? 0) + 1;

    this.sequences.set(bearId, seq);

    return seq;
  }

  async listEventsSince(
    bearId: string,
    lastSeen: number
  ): Promise<CommentEventData[]> {
    return this.events.filter(
      (event) => event.bearId === bearId && event.seq > lastSeen
    );
  }
}
