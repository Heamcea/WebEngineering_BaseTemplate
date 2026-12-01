import { setTimeout as sleep } from 'node:timers/promises';

import { pool } from './db/pool.js';

import {
  claimNext,
  markDone,
  markFailed,
  recoverStaleJobs,
  type Job,
} from './repositories/drizzle-job-repository.js';

import { moderateComment } from './jobs/moderate-comment.js';

const visibilityTimeout = Number(
  process.env.WORKER_VISIBILITY_TIMEOUT_SECONDS ?? 300
);

const processingDelay = Number(process.env.WORKER_DELAY_MS ?? 0);

if (
  !Number.isSafeInteger(visibilityTimeout) ||
  visibilityTimeout <= 0 ||
  !Number.isSafeInteger(processingDelay) ||
  processingDelay < 0 ||
  processingDelay >= visibilityTimeout * 1000
) {
  throw new Error('Invalid worker configuration');
}

const controller = new AbortController();

function stop(): void {
  controller.abort();
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);

pool.on('error', (error) => {
  console.error('Worker database error:', error);
});

async function handleJob(job: Job): Promise<void> {
  switch (job.type) {
    case 'moderate-comment':
      await moderateComment(job.payload);
      break;

    default:
      throw new Error(`Unknown job type: ${job.type}`);
  }
}

async function runWorker(): Promise<void> {
  console.log('Worker started. PID:', process.pid);
  console.log('Visibility timeout:', visibilityTimeout);
  console.log('Processing delay:', processingDelay);

  try {
    while (!controller.signal.aborted) {
      try {
        await recoverStaleJobs(visibilityTimeout);

        const job = await claimNext();

        if (job === undefined) {
          await sleep(1000);
          continue;
        }

        console.log('Job claimed:', job.id, 'Attempt:', job.attempts);

        try {
          // Optional für den Crash-Test
          if (processingDelay > 0) {
            await sleep(processingDelay);
          }

          await handleJob(job);
          await markDone(job);

          console.log('Job completed:', job.id);
        } catch (error: unknown) {
          const message =
            error instanceof Error ? error.message : 'Unknown job error';

          await markFailed(job, message);

          console.error('Job failed:', job.id, message);
        }
      } catch (error: unknown) {
        console.error('Worker error:', error);
        await sleep(1000);
      }
    }
  } finally {
    await pool.end();
    console.log('Worker stopped');
  }
}

await runWorker();
