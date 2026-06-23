import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "./db";
import {
  InsertRecallContact,
  InsertRecallItem,
  InsertRecallProject,
  InsertRecallTask,
  RecallContact,
  RecallItem,
  RecallProject,
  RecallTask,
  recallContacts,
  recallItems,
  recallProjects,
  recallTasks,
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

export type ProjectInput = {
  name: string;
  description?: string | null;
  color?: string | null;
  status?: RecallProject["status"];
  customerContactId?: number | null;
  material?: string | null;
  process?: string | null;
  dueDate?: string | null;
};

export async function createProject(
  openId: string,
  data: ProjectInput
): Promise<RecallProject> {
  const db = await requireDb();
  const values: InsertRecallProject = {
    openId,
    name: data.name,
    description: data.description ?? null,
    color: data.color ?? null,
    status: data.status ?? "aktiv",
    customerContactId: data.customerContactId ?? null,
    material: data.material ?? null,
    process: data.process ?? null,
    dueDate: data.dueDate ?? null,
  };
  const res = await db.insert(recallProjects).values(values).$returningId();
  const id = res[0].id;
  return (await getProject(openId, id))!;
}

export async function getProject(
  openId: string,
  id: number
): Promise<RecallProject | undefined> {
  const db = await requireDb();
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
  patch: Partial<InsertRecallProject>
): Promise<void> {
  const db = await requireDb();
  await db
    .update(recallProjects)
    .set(patch)
    .where(and(eq(recallProjects.id, id), eq(recallProjects.openId, openId)));
}

export async function saveProjectSummary(
  openId: string,
  id: number,
  summary: Record<string, unknown>
): Promise<void> {
  const db = await requireDb();
  await db
    .update(recallProjects)
    .set({ summaryCache: summary, summaryUpdatedAt: new Date() })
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
  opts: {
    projectId?: number | null;
    type?: string;
    status?: "inbox" | "filed";
    includeArchived?: boolean;
  } = {}
): Promise<RecallItem[]> {
  const db = await requireDb();
  const conditions = [eq(recallItems.openId, openId)];
  if (opts.projectId != null) conditions.push(eq(recallItems.projectId, opts.projectId));
  if (opts.type) conditions.push(eq(recallItems.type, opts.type as RecallItem["type"]));
  if (opts.status) conditions.push(eq(recallItems.status, opts.status));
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
// Kontakte (Kunden / Lieferanten / Ansprechpartner)
// ---------------------------------------------------------------------------
export async function listContacts(openId: string): Promise<RecallContact[]> {
  const db = await requireDb();
  return db
    .select()
    .from(recallContacts)
    .where(eq(recallContacts.openId, openId))
    .orderBy(desc(recallContacts.updatedAt));
}

export async function createContact(
  openId: string,
  data: Omit<InsertRecallContact, "openId" | "id">
): Promise<RecallContact> {
  const db = await requireDb();
  const res = await db
    .insert(recallContacts)
    .values({ ...data, openId })
    .$returningId();
  const rows = await db
    .select()
    .from(recallContacts)
    .where(and(eq(recallContacts.id, res[0].id), eq(recallContacts.openId, openId)))
    .limit(1);
  return rows[0];
}

export async function updateContact(
  openId: string,
  id: number,
  patch: Partial<InsertRecallContact>
): Promise<void> {
  const db = await requireDb();
  await db
    .update(recallContacts)
    .set(patch)
    .where(and(eq(recallContacts.id, id), eq(recallContacts.openId, openId)));
}

export async function deleteContact(openId: string, id: number): Promise<void> {
  const db = await requireDb();
  await db
    .delete(recallContacts)
    .where(and(eq(recallContacts.id, id), eq(recallContacts.openId, openId)));
}

/** Findet einen Kontakt per (case-insensitivem) Namen – für Auto-Verknüpfung. */
export async function findContactByName(
  openId: string,
  name: string
): Promise<RecallContact | undefined> {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return undefined;
  const all = await listContacts(openId);
  return all.find(
    c =>
      c.name.toLowerCase() === wanted ||
      (c.company ?? "").toLowerCase() === wanted
  );
}

// ---------------------------------------------------------------------------
// Aufgaben
// ---------------------------------------------------------------------------
export async function listTasks(
  openId: string,
  opts: { status?: "offen" | "erledigt"; projectId?: number | null } = {}
): Promise<RecallTask[]> {
  const db = await requireDb();
  const conditions = [eq(recallTasks.openId, openId)];
  if (opts.status) conditions.push(eq(recallTasks.status, opts.status));
  if (opts.projectId != null) conditions.push(eq(recallTasks.projectId, opts.projectId));
  return db
    .select()
    .from(recallTasks)
    .where(and(...conditions))
    .orderBy(desc(recallTasks.createdAt));
}

export async function createTask(
  openId: string,
  data: { title: string; projectId?: number | null; sourceItemId?: number | null; dueDate?: string | null }
): Promise<RecallTask> {
  const db = await requireDb();
  const values: InsertRecallTask = {
    openId,
    title: data.title,
    projectId: data.projectId ?? null,
    sourceItemId: data.sourceItemId ?? null,
    dueDate: data.dueDate ?? null,
  };
  const res = await db.insert(recallTasks).values(values).$returningId();
  const rows = await db
    .select()
    .from(recallTasks)
    .where(and(eq(recallTasks.id, res[0].id), eq(recallTasks.openId, openId)))
    .limit(1);
  return rows[0];
}

export async function updateTask(
  openId: string,
  id: number,
  patch: { title?: string; status?: "offen" | "erledigt"; dueDate?: string | null; projectId?: number | null }
): Promise<void> {
  const db = await requireDb();
  const set: Partial<InsertRecallTask> = { ...patch };
  if (patch.status === "erledigt") set.completedAt = new Date();
  if (patch.status === "offen") set.completedAt = null;
  await db
    .update(recallTasks)
    .set(set)
    .where(and(eq(recallTasks.id, id), eq(recallTasks.openId, openId)));
}

export async function deleteTask(openId: string, id: number): Promise<void> {
  const db = await requireDb();
  await db
    .delete(recallTasks)
    .where(and(eq(recallTasks.id, id), eq(recallTasks.openId, openId)));
}

// ---------------------------------------------------------------------------
// Backup
// ---------------------------------------------------------------------------
export type RecallExport = {
  version: 2;
  exportedAt: string;
  projects: RecallProject[];
  items: RecallItem[];
  contacts: RecallContact[];
  tasks: RecallTask[];
};

export async function exportAll(openId: string): Promise<RecallExport> {
  const db = await requireDb();
  const [projects, items, contacts, tasks] = await Promise.all([
    db.select().from(recallProjects).where(eq(recallProjects.openId, openId)),
    db.select().from(recallItems).where(eq(recallItems.openId, openId)),
    db.select().from(recallContacts).where(eq(recallContacts.openId, openId)),
    db.select().from(recallTasks).where(eq(recallTasks.openId, openId)),
  ]);
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    projects,
    items,
    contacts,
    tasks,
  };
}

/**
 * Importiert ein Backup. Bestehende Daten des Nutzers werden ersetzt
 * (vollständige Wiederherstellung), damit der Datenstand eindeutig ist.
 */
export async function importAll(
  openId: string,
  data: Partial<RecallExport>
): Promise<{ projects: number; items: number; contacts: number; tasks: number }> {
  const db = await requireDb();

  await db.delete(recallTasks).where(eq(recallTasks.openId, openId));
  await db.delete(recallItems).where(eq(recallItems.openId, openId));
  await db.delete(recallContacts).where(eq(recallContacts.openId, openId));
  await db.delete(recallProjects).where(eq(recallProjects.openId, openId));

  // Kontakte zuerst (Projekte/Items referenzieren sie).
  const contactIdMap = new Map<number, number>();
  for (const c of data.contacts ?? []) {
    const res = await db
      .insert(recallContacts)
      .values({
        openId,
        name: c.name,
        kind: c.kind ?? "kunde",
        company: c.company ?? null,
        email: c.email ?? null,
        phone: c.phone ?? null,
        notes: c.notes ?? null,
      })
      .$returningId();
    contactIdMap.set(c.id, res[0].id);
  }

  const projectIdMap = new Map<number, number>();
  for (const p of data.projects ?? []) {
    const res = await db
      .insert(recallProjects)
      .values({
        openId,
        name: p.name,
        description: p.description ?? null,
        color: p.color ?? null,
        status: p.status ?? "aktiv",
        customerContactId:
          p.customerContactId != null ? contactIdMap.get(p.customerContactId) ?? null : null,
        material: p.material ?? null,
        process: p.process ?? null,
        dueDate: p.dueDate ?? null,
      })
      .$returningId();
    projectIdMap.set(p.id, res[0].id);
  }

  const itemIdMap = new Map<number, number>();
  for (const it of data.items ?? []) {
    const res = await db
      .insert(recallItems)
      .values({
        openId,
        projectId: it.projectId != null ? projectIdMap.get(it.projectId) ?? null : null,
        contactId: it.contactId != null ? contactIdMap.get(it.contactId) ?? null : null,
        type: it.type,
        status: it.status ?? "filed",
        sourceType: it.sourceType ?? "text",
        title: it.title ?? null,
        content: it.content,
        summary: it.summary ?? null,
        tags: it.tags ?? null,
        meta: it.meta ?? null,
        embedding: it.embedding ?? null,
        embeddingModel: it.embeddingModel ?? null,
        fileUrl: it.fileUrl ?? null,
        fileName: it.fileName ?? null,
        fileMime: it.fileMime ?? null,
        fileSize: it.fileSize ?? null,
        pinned: it.pinned ?? false,
        archivedAt: it.archivedAt ? new Date(it.archivedAt) : null,
      })
      .$returningId();
    itemIdMap.set(it.id, res[0].id);
  }

  let taskCount = 0;
  for (const t of data.tasks ?? []) {
    await db.insert(recallTasks).values({
      openId,
      projectId: t.projectId != null ? projectIdMap.get(t.projectId) ?? null : null,
      sourceItemId: t.sourceItemId != null ? itemIdMap.get(t.sourceItemId) ?? null : null,
      title: t.title,
      status: t.status ?? "offen",
      dueDate: t.dueDate ?? null,
      completedAt: t.completedAt ? new Date(t.completedAt) : null,
    });
    taskCount++;
  }

  return {
    projects: projectIdMap.size,
    items: itemIdMap.size,
    contacts: contactIdMap.size,
    tasks: taskCount,
  };
}
