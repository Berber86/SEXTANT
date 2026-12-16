import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, ensureSchema } from "./db";
import { users, nodeStates, assessmentLogs } from "./schema";
import type { AssessInput, Report, StoredAssessment } from "./types";

/**
 * Репозиторий оценок: Drizzle/SQLite первичен; если нативный драйвер
 * недоступен (ограниченная среда), используется JSON-фолбэк в /tmp,
 * чтобы Dual-View всегда мог отчитаться о последнем прохождении.
 */

interface FallbackFile {
  records: Record<string, StoredAssessment>;
}

const FALLBACK_PATH = process.env.VERCEL
  ? "/tmp/sextant-fallback.json"
  : path.join(process.cwd(), "data", "fallback.json");

let mode: "db" | "fallback" | null = null;

function readFallback(): FallbackFile {
  try {
    if (fs.existsSync(FALLBACK_PATH)) {
      return JSON.parse(fs.readFileSync(FALLBACK_PATH, "utf8")) as FallbackFile;
    }
  } catch {
    /* ignore */
  }
  return { records: {} };
}

function writeFallback(f: FallbackFile) {
  try {
    fs.mkdirSync(path.dirname(FALLBACK_PATH), { recursive: true });
    const keys = Object.keys(f.records);
    if (keys.length > 50) {
      const sorted = keys.sort(
        (a, b) => Date.parse(f.records[b].createdAt) - Date.parse(f.records[a].createdAt)
      );
      for (const k of sorted.slice(50)) delete f.records[k];
    }
    fs.writeFileSync(FALLBACK_PATH, JSON.stringify(f));
  } catch {
    /* read-only fs — держим в памяти */
    memory = f.records;
  }
}

let memory: Record<string, StoredAssessment> = {};

async function initMode(): Promise<"db" | "fallback"> {
  if (mode) return mode;
  try {
    await ensureSchema();
    mode = "db";
  } catch (e) {
    console.warn("[store] SQLite недоступен, переключаюсь на JSON-фолбэк:", (e as Error).message);
    mode = "fallback";
  }
  return mode;
}

export async function saveAssessment(payload: AssessInput, report: Report): Promise<string> {
  const id = randomUUID();
  const userId = randomUUID();
  const createdAt = new Date().toISOString();
  const record: StoredAssessment = { id, createdAt, payload, report: { ...report, id, createdAt } };

  const m = await initMode();
  if (m === "db") {
    try {
      const { db } = getDb();
      await db.insert(users).values({ id: userId, createdAt: new Date() }).run();
      for (const s of report.spheres) {
        await db
          .insert(nodeStates)
          .values({
            id: randomUUID(),
            userId,
            sphere: s.sphere,
            status: "active",
            score: s.score100,
            friction: s.friction,
            confidence: s.confidence,
            updatedAt: new Date(),
          })
          .run();
      }
      for (const l of report.locked) {
        await db
          .insert(nodeStates)
          .values({
            id: randomUUID(),
            userId,
            sphere: l.sphere,
            status: "locked",
            score: null,
            friction: null,
            confidence: null,
            updatedAt: new Date(),
          })
          .run();
      }
      await db
        .insert(assessmentLogs)
        .values({
          id,
          userId,
          payload: JSON.stringify(payload),
          result: JSON.stringify(record.report),
          createdAt: new Date(),
        })
        .run();
      return id;
    } catch (e) {
      console.warn("[store] запись в SQLite не удалась, фолбэк:", (e as Error).message);
      mode = "fallback";
    }
  }

  const f = readFallback();
  f.records[id] = record;
  if (Object.keys(memory).length > 0 && Object.keys(f.records).length === 0) f.records = memory;
  writeFallback(f);
  memory = f.records;
  return id;
}

export async function getAssessment(id: string): Promise<StoredAssessment | null> {
  const m = await initMode();
  if (m === "db") {
    try {
      const { db } = getDb();
      const rows = await db.select().from(assessmentLogs).where(eq(assessmentLogs.id, id)).limit(1);
      const row = rows[0];
      if (row) {
        return {
          id: row.id,
          createdAt: row.createdAt.toISOString(),
          payload: JSON.parse(row.payload) as AssessInput,
          report: JSON.parse(row.result) as Report,
        };
      }
    } catch (e) {
      console.warn("[store] чтение из SQLite не удалось, фолбэк:", (e as Error).message);
      mode = "fallback";
    }
  }
  if (memory[id]) return memory[id];
  const f = readFallback();
  return f.records[id] ?? null;
}
