import { useEffect, useState, useRef } from 'react';

import { HighlightText } from '../search/HighlightText';

import type { FormEvent, ReactElement } from 'react';

import { getProblemDetail } from '../../problem';

import { apiUrl } from '../../api';
import type { AuthUser } from '../../auth';

interface Comment {
  id: string;
  bearId: string;
  author: string;
  authorId: string | null;
  text: string;
  createdAt: string;
}

interface CommentsProps {
  bearId: string;
  searchTerm: string;
  user: AuthUser | null;
}

export function Comments({
  bearId,
  searchTerm,
  user,
}: CommentsProps): ReactElement {
  const [showComments, setShowComments] = useState(false);

  const [name, setName] = useState('');
  const [comment, setComment] = useState('');

  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    let eventSource: EventSource | undefined;
    let retryTimer: number | undefined;
    let lastEventId = '0';

    function connect(): void {
      if (controller.signal.aborted) {
        return;
      }

      eventSource?.close();

      const source = new EventSource(
        apiUrl(
          `/api/bears/${bearId}/comments/stream?lastEventId=${encodeURIComponent(lastEventId)}`
        )
      );

      eventSource = source;

      source.onopen = () => {
        console.log('SSE connected');
      };

      source.addEventListener(
        'comment.created',
        (event: MessageEvent<string>) => {
          const newComment = JSON.parse(event.data) as Comment;

          lastEventId = event.lastEventId;

          setComments((currentComments) => {
            if (currentComments.some((item) => item.id === newComment.id)) {
              return currentComments;
            }

            return [...currentComments, newComment];
          });
        }
      );

      source.addEventListener(
        'comment.deleted',
        (event: MessageEvent<string>) => {
          const deletedComment = JSON.parse(event.data) as {
            id: string;
          };

          lastEventId = event.lastEventId;

          setComments((currentComments) =>
            currentComments.filter((item) => item.id !== deletedComment.id)
          );
        }
      );

      source.onerror = () => {
        if (controller.signal.aborted || source !== eventSource) {
          return;
        }

        console.log('SSE connection interrupted', source.readyState);

        // Falls der automatische Reconnect nicht mehr aktiv ist
        if (source.readyState === EventSource.CLOSED) {
          source.close();

          if (retryTimer !== undefined) {
            window.clearTimeout(retryTimer);
          }

          retryTimer = window.setTimeout(() => {
            retryTimer = undefined;
            connect();
          }, 3000);
        }
      };
    }

    async function loadComments(): Promise<void> {
      setLoading(true);
      setError(null);
      setComments([]);

      try {
        const response = await fetch(apiUrl(`/api/bears/${bearId}/comments`), {
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(await getProblemDetail(response));
        }

        const data = (await response.json()) as Comment[];

        if (controller.signal.aborted) {
          return;
        }

        setComments(data);

        connect();
      } catch (error: unknown) {
        if (!controller.signal.aborted) {
          setError(
            error instanceof Error ? error.message : 'Could not load comments.'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadComments();

    return () => {
      controller.abort();
      eventSource?.close();

      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [bearId]);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void submitComment();
  }

  async function submitComment(): Promise<void> {
    const pendingSubmission = useRef<{
      fingerprint: string;
      key: string;
    } | null>(null);

    const submitting = useRef(false);
    const trimmedName = name.trim();
    const trimmedComment = comment.trim();

    if (
      trimmedName === '' ||
      trimmedComment === '' ||
      user === null ||
      submitting.current
    ) {
      return;
    }

    const body = JSON.stringify({
      author: trimmedName,
      text: trimmedComment,
    });

    const fingerprint = JSON.stringify([user.id, bearId, body]);

    // Gleicher Request bekommt bei einem Retry denselben Key
    if (
      pendingSubmission.current === null ||
      pendingSubmission.current.fingerprint !== fingerprint
    ) {
      pendingSubmission.current = {
        fingerprint,
        key: crypto.randomUUID(),
      };
    }

    const key = pendingSubmission.current.key;

    submitting.current = true;
    setError(null);

    try {
      const response = await fetch(apiUrl(`/api/bears/${bearId}/comments`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
        body,
      });

      if (!response.ok) {
        throw new Error(await getProblemDetail(response));
      }

      // Erst nach erfolgreichem Request den Key entfernen
      pendingSubmission.current = null;

      setName('');
      setComment('');
    } catch (error: unknown) {
      setError(
        error instanceof Error ? error.message : 'Could not create comment.'
      );
    } finally {
      submitting.current = false;
    }
  }

  async function handleDelete(commentId: string): Promise<void> {
    setError(null);

    try {
      const response = await fetch(apiUrl(`/api/comments/${commentId}`), {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error(await getProblemDetail(response));
      }
    } catch (error: unknown) {
      setError(
        error instanceof Error ? error.message : 'Could not delete comment.'
      );
    }
  }

  return (
    <section className="comments">
      <button
        type="button"
        className="show-hide"
        onClick={() => {
          setShowComments((currentValue) => !currentValue);
        }}
      >
        {showComments ? 'Hide comments' : 'Show comments'}
      </button>

      {showComments && (
        <div className="comment-wrapper">
          {user !== null ? (
            <>
              <h2>
                <HighlightText text="Add comment" query={searchTerm} />
              </h2>

              <form className="comment-form" onSubmit={handleSubmit}>
                <div className="flex-pair">
                  Your name:
                  <input
                    type="text"
                    name="name"
                    placeholder="Enter your name"
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                    }}
                    required
                  />
                </div>

                <div className="flex-pair">
                  Your comment:
                  <input
                    type="text"
                    name="comment"
                    placeholder="Enter your comment"
                    value={comment}
                    onChange={(event) => {
                      setComment(event.target.value);
                    }}
                    required
                  />
                </div>

                <div>
                  <input type="submit" value="Submit comment" />
                </div>
              </form>
            </>
          ) : (
            <p>Please log in to write a comment.</p>
          )}

          {error !== null && <p>{error}</p>}

          <h2>
            <HighlightText text="Comments" query={searchTerm} />
          </h2>

          {loading ? (
            <p>Loading comments...</p>
          ) : (
            <ul className="comment-container">
              {comments.map((item) => (
                <li key={item.id}>
                  <p>
                    <HighlightText text={item.author} query={searchTerm} />
                  </p>

                  <p>
                    <HighlightText text={item.text} query={searchTerm} />
                  </p>

                  {user !== null &&
                    (user.id === item.authorId ||
                      user.role === 'moderator') && (
                      <button
                        type="button"
                        onClick={() => {
                          void handleDelete(item.id);
                        }}
                      >
                        Delete
                      </button>
                    )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
