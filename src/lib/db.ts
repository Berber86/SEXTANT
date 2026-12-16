import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

/**
 * SQLite через libsql. Локально файл в ./data, на Vercel — /tmp (эфемерный,
 * но достаточный для одного прохождения; клиент дополнительно кэширует отчёт).
 */
export function resolveDbUrl(): string {
  if (process.env.TURSO_DATABASE_URL) return process.env.TURSO_DATABASE_URL;
  if (process.env.VERCEL) return "file:/tmp/sextant.db";
  return "file:./data/sextant.db";
}

export interface DbHandle {
  db: LibSQLDatabase<typeof schema>;
  client: Client;
}

let cached: DbHandle | null = null;

export function getDb(): DbHandle {
  if (cached) return cached;
  const url = resolveDbUrl();
  if (url.startsWith("file:")) {
    const p = url.slice("file:".length);
    const dir = path.dirname(path.resolve(p));
    fs.mkdirSync(dir, { recursive: true });
  }
  const client = createClient({ url });
  const db = drizzle(client, { schema });
  cached = { db, client };
  return cached;
}

const DDL = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS node_states (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    sphere TEXT NOT NULL,
    status TEXT NOT NULL,
    score INTEGER,
    friction INTEGER,
    confidence INTEGER,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS assessment_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    result TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
];

let ensured = false;

export async function ensureSchema(): Promise<void> {
  if (ensured) return;
  const { client } = getDb();
  for (const stmt of DDL) await client.execute(stmt);
  ensured = true;
}
