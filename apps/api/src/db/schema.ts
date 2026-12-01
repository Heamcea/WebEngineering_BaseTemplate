import {
  pgTable,
  text,
  timestamp,
  uuid,
  index,
  integer,
  jsonb,
  primaryKey,
  bigint,
} from 'drizzle-orm/pg-core';

import { sql } from 'drizzle-orm';

export const bears = pgTable('bears', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  binomial: text('binomial').notNull().unique(),
  imageUrl: text('image_url'),
  range: text('range'),
  eventSeq: integer('event_seq').notNull().default(0),
  fetchedAt: timestamp('fetched_at', {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
});

export const comments = pgTable(
  'comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bearId: text('bear_id')
      .notNull()
      .references(() => bears.id, {
        onDelete: 'cascade',
      }),
    author: text('author').notNull(),
    text: text('text').notNull(),
    moderationStatus: text('moderation_status').notNull().default('unreviewed'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
    authorId: uuid('author_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    index('comments_bear_created_idx').on(
      table.bearId,
      table.createdAt,
      table.id
    ),
  ]
);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('user'),
  createdAt: timestamp('created_at', {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
});

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),

  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, {
      onDelete: 'cascade',
    }),

  expiresAt: timestamp('expires_at', {
    withTimezone: true,
  }).notNull(),
});

export const commentEvents = pgTable(
  'comment_events',
  {
    bearId: text('bear_id')
      .notNull()
      .references(() => bears.id, {
        onDelete: 'cascade',
      }),
    seq: integer('seq').notNull(),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.bearId, table.seq],
    }),
  ]
);

export const jobs = pgTable(
  'jobs',
  {
    id: bigint('id', { mode: 'number' })
      .primaryKey()
      .generatedAlwaysAsIdentity(),

    type: text('type').notNull(),

    payload: jsonb('payload').notNull(),

    status: text('status').notNull().default('queued'),

    attempts: integer('attempts').notNull().default(0),

    runAt: timestamp('run_at', {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),

    lockedAt: timestamp('locked_at', {
      withTimezone: true,
    }),

    lastError: text('last_error'),
  },
  (table) => [
    index('jobs_ready')
      .on(table.runAt)
      .where(sql`${table.status} = 'queued'`),
  ]
);

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, {
        onDelete: 'cascade',
      }),

    key: text('key').notNull(),

    fingerprint: text('fingerprint').notNull(),

    responseStatus: integer('response_status'),

    responseBody: jsonb('response_body'),

    createdAt: timestamp('created_at', {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.key],
    }),
  ]
);
