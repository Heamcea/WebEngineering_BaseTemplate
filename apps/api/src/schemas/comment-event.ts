import { z } from 'zod';

import { BearId } from './bear.js';
import { Comment } from './comment.js';

export const CommentEvent = z.discriminatedUnion('type', [
  z.object({
    bearId: BearId,
    seq: z.number().int().positive(),
    type: z.literal('comment.created'),
    data: Comment,
  }),
  z.object({
    bearId: BearId,
    seq: z.number().int().positive(),
    type: z.literal('comment.deleted'),
    data: z.object({
      id: z.string().uuid(),
    }),
  }),
]);

export type CommentEventData = z.infer<typeof CommentEvent>;
