import { pgEnum, pgTable, text, timestamp, uuid, jsonb, numeric, integer, index } from 'drizzle-orm/pg-core';

export const nodeStatus = pgEnum('node_status', ['locked', 'active']);

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const nodeStates = pgTable('node_states', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  sphereId: text('sphere_id').notNull(),
  status: nodeStatus('status').default('locked').notNull(),
  score: numeric('score', { precision: 4, scale: 1 }),
  friction: numeric('friction', { precision: 4, scale: 2 }),
  confidence: numeric('confidence', { precision: 5, scale: 2 }),
  depthLevel: integer('depth_level').default(1).notNull(),
  auditSummary: text('audit_summary'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, table => ({ userSphereIdx: index('node_states_user_sphere_idx').on(table.userId, table.sphereId) }));

export const assessmentLogs = pgTable('assessment_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  stage: text('stage').notNull(),
  declaredScores: jsonb('declared_scores').$type<Record<string, number>>().notNull(),
  answers: jsonb('answers').$type<Array<{ sphereId: string; dilemmaId: string; answerId: string; weight: number }>>().notNull(),
  result: jsonb('result').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, table => ({ userCreatedIdx: index('assessment_logs_user_created_idx').on(table.userId, table.createdAt) }));
