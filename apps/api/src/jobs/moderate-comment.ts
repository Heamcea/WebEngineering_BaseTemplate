import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '../db/db.js';
import { comments } from '../db/schema.js';

const ModerationPayload = z.object({
  commentId: z.string().uuid(),
});

export async function moderateComment(payload: unknown): Promise<void> {
  const { commentId } = ModerationPayload.parse(payload);

  const [comment] = await db
    .select()
    .from(comments)
    .where(eq(comments.id, commentId))
    .limit(1);

  if (comment === undefined) {
    return;
  }

  const suspicious = /\b(spam|scam)\b|https?:\/\//i.test(comment.text);

  const status = suspicious ? 'flagged' : 'approved';

  await db
    .update(comments)
    .set({
      moderationStatus: status,
    })
    .where(
      and(eq(comments.id, commentId), eq(comments.moderationStatus, 'pending'))
    );
}
