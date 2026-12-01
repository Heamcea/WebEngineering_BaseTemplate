import type { CommentData, NewCommentData } from '../schemas/comment.js';
import type { CommentEventData } from '../schemas/comment-event.js';

export interface CommentIdempotency {
  key: string;
  fingerprint: string;
}

export interface CommentRepository {
  listByBear: (bearId: string) => Promise<CommentData[]>;

  findById: (id: string) => Promise<CommentData | undefined>;

  create: (
    bearId: string,
    input: NewCommentData,
    authorId: string,
    idempotency?: CommentIdempotency
  ) => Promise<CommentData>;

  delete: (commentId: string) => Promise<boolean>;

  listEventsSince: (
    bearId: string,
    lastSeen: number
  ) => Promise<CommentEventData[]>;
}
