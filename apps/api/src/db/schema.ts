import {
  pgTable,
  text,
  timestamp,
  uuid,
  index,
  integer,
  jsonb,
  primaryKey,
} from 'drizzle-orm/pg-core';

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
