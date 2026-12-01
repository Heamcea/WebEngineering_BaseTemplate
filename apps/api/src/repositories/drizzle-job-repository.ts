import { and, asc, eq, lt, lte, sql } from 'drizzle-orm';

import { db } from '../db/db.js';
import { jobs } from '../db/schema.js';

export type Job = typeof jobs.$inferSelect;

export async function claimNext(): Promise<Job | undefined> {
  return await db.transaction(async (tx) => {
    const [job] = await tx
      .select()
      .from(jobs)
      .where(and(eq(jobs.status, 'queued'), lte(jobs.runAt, sql`now()`)))
      .orderBy(asc(jobs.runAt), asc(jobs.id))
      .limit(1)
      .for('update', {
        skipLocked: true,
      });

    if (job === undefined) {
      return undefined;
    }

    const [claimedJob] = await tx
      .update(jobs)
      .set({
        status: 'running',
        lockedAt: sql`now()`,
        attempts: sql`${jobs.attempts} + 1`,
      })
      .where(eq(jobs.id, job.id))
      .returning();

    return claimedJob;
  });
}

export async function markDone(job: Job): Promise<void> {
  await db
    .update(jobs)
    .set({
      status: 'done',
      lockedAt: null,
      lastError: null,
    })
    .where(
      and(
        eq(jobs.id, job.id),
        eq(jobs.status, 'running'),
        eq(jobs.attempts, job.attempts)
      )
    );
}

export async function markFailed(job: Job, error: string): Promise<void> {
  const backoffSeconds = 10 * Math.pow(2, job.attempts);

  await db
    .update(jobs)
    .set({
      status: job.attempts >= 3 ? 'dead' : 'queued',
      runAt: sql`now() + make_interval(secs => ${backoffSeconds})`,
      lockedAt: null,
      lastError: error,
    })
    .where(
      and(
        eq(jobs.id, job.id),
        eq(jobs.status, 'running'),
        eq(jobs.attempts, job.attempts)
      )
    );
}

export async function recoverStaleJobs(timeoutSeconds: number): Promise<void> {
  await db
    .update(jobs)
    .set({
      status: sql`
        CASE
          WHEN ${jobs.attempts} >= 3 THEN 'dead'
          ELSE 'queued'
        END
      `,
      lockedAt: null,
      lastError: 'Worker visibility timeout expired',
      runAt: sql`now()`,
    })
    .where(
      and(
        eq(jobs.status, 'running'),
        lt(jobs.lockedAt, sql`now() - make_interval(secs => ${timeoutSeconds})`)
      )
    );
}
