import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "./db";
import {
  InsertRecallItem,
  InsertRecallProject,
  RecallItem,
  RecallProject,
  recallItems,
  recallProjects,
} from "../drizzle/schema";

class DbUnavailableError extends Error {
  constructor() {
    super(
      "Die Datenbank ist nicht verfügbar. Recall benötigt eine konfigurierte DATABASE_URL."
    );
    this.name = "DbUnavailableError";
  }
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new DbUnavailableError();
  return db;
}

// ---------------------------------------------------------------------------
// Projekte
// ---------------------------------------------------------------------------
export async function listProjects(openId: string): Promise<RecallProject[]> {
  const db = await requireDb();
  return db
    .select()
    .from(recallProjects)
    .where(eq(recallProjects.openId, openId))
    .orderBy(desc(recallProjects.updatedAt));
}

export async function createProject(
  openId: string,
  data: { name: string; description?: string | null; color?: string | null }
): Promise<RecallProject> {
  const db = await requireDb();
  const values: InsertRecallProject = {
    openId,
    name: data.name,
    description: data.description ?? null,
    color: data.color ?? null,
  };
  const res = await db.insert(recallProjects).values(values).$returningId();
  const id = res[0].id;
  const rows = await db
    .select()
    .from(recallProjects)
    .where(and(eq(recallProjects.id, id), eq(recallProjects.openId, openId)))
    .limit(1);
  return rows[0];
}

export async function updateProject(
  openId: string,
  id: number,
  patch: { name?: string; description?: string | null; color?: string | null }
): Promise<void> {
  const db = await requireDb();
  await db
    .update(recallProjects)
    .set(patch)
    .where(and(eq(recallProjects.id, id), eq(recallProjects.openId, openId)));
}

export async function deleteProject(openId: string, id: number): Promise<void> {
  const db = await requireDb();
  // Erinnerungen bleiben erhalten, verlieren aber die Projektzuordnung.
  await db
    .update(recallItems)
    .set({ projectId: null })
    .where(and(eq(recallItems.projectId, id), eq(recallItems.openId, openId)));
  await db
    .delete(recallProjects)
    .where(and(eq(recallProjects.id, id), eq(recallProjects.openId, openId)));
}

// ---------------------------------------------------------------------------
// Erinnerungen
// ---------------------------------------------------------------------------
export async function listItems(
  openId: string,
  opts: { projectId?: number | null; type?: string; includeArchived?: boolean } = {}
): Promise<RecallItem[]> {
  const db = await requireDb();
  const conditions = [eq(recallItems.openId, openId)];
  if (opts.projectId != null) conditions.push(eq(recallItems.projectId, opts.projectId));
  if (opts.type) conditions.push(eq(recallItems.type, opts.type as RecallItem["type"]));
  if (!opts.includeArchived) conditions.push(isNull(recallItems.archivedAt));

  return db
    .select()
    .from(recallItems)
    .where(and(...conditions))
    .orderBy(desc(recallItems.pinned), desc(recallItems.updatedAt));
}

export async function getItem(
  openId: string,
  id: number
): Promise<RecallItem | undefined> {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(recallItems)
    .where(and(eq(recallItems.id, id), eq(recallItems.openId, openId)))
    .limit(1);
  return rows[0];
}

export async function insertItem(values: InsertRecallItem): Promise<RecallItem> {
  const db = await requireDb();
  const res = await db.insert(recallItems).values(values).$returningId();
  const id = res[0].id;
  const item = await getItem(values.openId, id);
  if (!item) throw new Error("Eintrag konnte nach dem Speichern nicht geladen werden.");
  return item;
}

export async function updateItem(
  openId: string,
  id: number,
  patch: Partial<InsertRecallItem>
): Promise<void> {
  const db = await requireDb();
  await db
    .update(recallItems)
    .set(patch)
    .where(and(eq(recallItems.id, id), eq(recallItems.openId, openId)));
}

export async function deleteItem(openId: string, id: number): Promise<void> {
  const db = await requireDb();
  await db
    .delete(recallItems)
    .where(and(eq(recallItems.id, id), eq(recallItems.openId, openId)));
}

export async function touchSurfaced(openId: string, ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await requireDb();
  await db
    .update(recallItems)
    .set({ lastSurfacedAt: new Date() })
    .where(and(eq(recallItems.openId, openId), inArray(recallItems.id, ids)));
}

/** Alle (nicht archivierten) Einträge eines Nutzers – für die Suche im Speicher. */
export async function allActiveItems(openId: string): Promise<RecallItem[]> {
  return listItems(openId, { includeArchived: false });
}

// ---------------------------------------------------------------------------
// Backup
// ---------------------------------------------------------------------------
export type RecallExport = {
  version: 1;
  exportedAt: string;
  projects: RecallProject[];
  items: RecallItem[];
};

export async function exportAll(openId: string): Promise<RecallExport> {
  const db = await requireDb();
  const projects = await db
    .select()
    .from(recallProjects)
    .where(eq(recallProjects.openId, openId));
  const items = await db
    .select()
    .from(recallItems)
    .where(eq(recallItems.openId, openId));
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    projects,
    items,
  };
}

/**
 * Importiert ein Backup. Bestehende Einträge des Nutzers werden ersetzt
 * (vollständige Wiederherstellung), damit der Datenstand eindeutig ist.
 */
export async function importAll(
  openId: string,
  data: RecallExport
): Promise<{ projects: number; items: number }> {
  const db = await requireDb();

  await db.delete(recallItems).where(eq(recallItems.openId, openId));
  await db.delete(recallProjects).where(eq(recallProjects.openId, openId));

  // Projekte neu anlegen und alte IDs auf neue IDs abbilden.
  const projectIdMap = new Map<number, number>();
  for (const p of data.projects ?? []) {
    const res = await db
      .insert(recallProjects)
      .values({
        openId,
        name: p.name,
        description: p.description ?? null,
        color: p.color ?? null,
      })
      .$returningId();
    projectIdMap.set(p.id, res[0].id);
  }

  let itemCount = 0;
  for (const it of data.items ?? []) {
    await db.insert(recallItems).values({
      openId,
      projectId: it.projectId != null ? projectIdMap.get(it.projectId) ?? null : null,
      type: it.type,
      title: it.title ?? null,
      content: it.content,
      summary: it.summary ?? null,
      tags: it.tags ?? null,
      meta: it.meta ?? null,
      embedding: it.embedding ?? null,
      embeddingModel: it.embeddingModel ?? null,
      pinned: it.pinned ?? false,
      archivedAt: it.archivedAt ? new Date(it.archivedAt) : null,
    });
    itemCount++;
  }

  return { projects: projectIdMap.size, items: itemCount };
}
