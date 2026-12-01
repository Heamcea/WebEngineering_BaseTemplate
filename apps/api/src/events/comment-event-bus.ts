import { EventEmitter } from 'node:events';

import type { CommentEventData } from '../schemas/comment-event.js';

export const commentEventBus = new EventEmitter();

export function publishCommentEvent(event: CommentEventData): void {
  commentEventBus.emit('comment', event);
}
