import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

/** Пользователи бортовой системы */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

/** Состояния узлов графа: locked/active, score, friction */
export const nodeStates = sqliteTable("node_states", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  sphere: text("sphere").notNull(),
  status: text("status").notNull(), // 'locked' | 'active'
  score: integer("score"), // 0-100, NULL для locked
  friction: integer("friction"),
  confidence: integer("confidence"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** Журнал прохождения оценки: входящее досье и результат скоринга */
export const assessmentLogs = sqliteTable("assessment_logs", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  payload: text("payload").notNull(), // JSON: sliders + answers
  result: text("result").notNull(), // JSON: Report
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});
