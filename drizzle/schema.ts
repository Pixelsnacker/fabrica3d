import { boolean, decimal, int, json, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// TODO: Add your tables here

/**
 * Pricing configuration for the F3 calculator.
 * Each row represents one manufacturing process with its price range and rules.
 * Admins can update these values via the /admin/preise panel.
 */
export const pricingConfig = mysqlTable("pricing_config", {
  id: int("id").autoincrement().primaryKey(),
  /** Internal key, e.g. "fdm", "sla", "cnc_fraesen" */
  processKey: varchar("processKey", { length: 64 }).notNull().unique(),
  /** Display name in German */
  labelDe: varchar("labelDe", { length: 128 }).notNull(),
  /** Display name in English */
  labelEn: varchar("labelEn", { length: 128 }).notNull(),
  /** Billing unit: 'cm3' = per cm³, 'hour' = per hour, 'object' = per object */
  unit: mysqlEnum("unit", ["cm3", "hour", "object"]).notNull(),
  /** Minimum price per unit (€, net) */
  pricePerUnitMin: decimal("pricePerUnitMin", { precision: 10, scale: 4 }).notNull(),
  /** Maximum price per unit (€, net) */
  pricePerUnitMax: decimal("pricePerUnitMax", { precision: 10, scale: 4 }).notNull(),
  /** Minimum order value per part (€, net) */
  minimumPrice: decimal("minimumPrice", { precision: 10, scale: 2 }).notNull(),
  /** Discount from 10 pcs (0–1, e.g. 0.15 = 15%) */
  discountFrom10: decimal("discountFrom10", { precision: 5, scale: 4 }).default("0.1500").notNull(),
  /** Discount from 50 pcs (0–1) */
  discountFrom50: decimal("discountFrom50", { precision: 5, scale: 4 }).default("0.2500").notNull(),
  /** Optional note shown in the calculator result */
  noteDe: text("noteDe"),
  noteEn: text("noteEn"),
  /** Sort order in the admin panel */
  sortOrder: int("sortOrder").default(0).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PricingConfig = typeof pricingConfig.$inferSelect;
export type InsertPricingConfig = typeof pricingConfig.$inferInsert;

/**
 * Site image registry – one row per image slot.
 * Admins can upload a new image via the /admin/bilder panel to replace any slot.
 */
export const siteImages = mysqlTable("site_images", {
  id: int("id").autoincrement().primaryKey(),
  /** Unique key identifying the image slot, e.g. "home_3ddruck", "cnc_fraesen" */
  imageKey: varchar("imageKey", { length: 128 }).notNull().unique(),
  /** Human-readable label shown in the admin panel */
  labelDe: varchar("labelDe", { length: 256 }).notNull(),
  /** Current CDN URL of the image */
  url: text("url").notNull(),
  /** Original filename for reference */
  filename: varchar("filename", { length: 256 }),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type SiteImage = typeof siteImages.$inferSelect;
export type InsertSiteImage = typeof siteImages.$inferInsert;

/**
 * Recall – das projektbezogene Wissens-/Gedächtnis-System für 3D-Druck & Fertigung.
 *
 * Idee (à la Recall.ai, aber fertigungsbezogen und ADS-freundlich):
 * Nutzer erfassen mit minimaler Reibung Gedanken, Lessons-Learned, Druckjob-
 * Einstellungen, Material- und Lieferantenwissen. Die KI fasst zusammen,
 * verschlagwortet und erzeugt ein Embedding; gesucht wird semantisch
 * (Cosine-Similarity über die gespeicherten Embeddings).
 */

/** Kunden, Lieferanten und Ansprechpartner. */
export const recallContacts = mysqlTable("recall_contacts", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  /** kunde = Kunde, lieferant = Lieferant, kontakt = sonstiger Ansprechpartner. */
  kind: mysqlEnum("kind", ["kunde", "lieferant", "kontakt"]).default("kunde").notNull(),
  company: varchar("company", { length: 200 }),
  email: varchar("email", { length: 320 }),
  phone: varchar("phone", { length: 64 }),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type RecallContact = typeof recallContacts.$inferSelect;
export type InsertRecallContact = typeof recallContacts.$inferInsert;

/** Optionale Projekt-Container, um Erinnerungen zu bündeln. */
export const recallProjects = mysqlTable("recall_projects", {
  id: int("id").autoincrement().primaryKey(),
  /** Besitzer (Manus OAuth openId) – jede Erinnerung gehört genau einem Nutzer. */
  openId: varchar("openId", { length: 64 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  description: text("description"),
  /** Frei wählbare Akzentfarbe (Hex), nur für die Darstellung. */
  color: varchar("color", { length: 20 }),
  /** Produktionsstatus des Projekts. */
  status: mysqlEnum("status", ["aktiv", "anfrage", "angebot", "produktion", "erledigt", "archiviert"])
    .default("aktiv")
    .notNull(),
  /** Verknüpfter Kunde (Kontakt). */
  customerContactId: int("customerContactId"),
  /** Domänenfelder (frei, optional). */
  material: varchar("material", { length: 200 }),
  process: varchar("process", { length: 200 }),
  dueDate: varchar("dueDate", { length: 20 }),
  /** Gecachte KI-Zusammenfassung (strukturierte Bereiche). */
  summaryCache: json("summaryCache").$type<Record<string, unknown>>(),
  summaryUpdatedAt: timestamp("summaryUpdatedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type RecallProject = typeof recallProjects.$inferSelect;
export type InsertRecallProject = typeof recallProjects.$inferInsert;

/** Aufgaben/Erinnerungen – immer mit (optionalem) Projektbezug. */
export const recallTasks = mysqlTable("recall_tasks", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull(),
  projectId: int("projectId"),
  /** Ursprungs-Erinnerung, aus der die Aufgabe erkannt wurde. */
  sourceItemId: int("sourceItemId"),
  title: varchar("title", { length: 300 }).notNull(),
  status: mysqlEnum("status", ["offen", "erledigt"]).default("offen").notNull(),
  /** Fälligkeit als YYYY-MM-DD (optional). */
  dueDate: varchar("dueDate", { length: 20 }),
  completedAt: timestamp("completedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type RecallTask = typeof recallTasks.$inferSelect;
export type InsertRecallTask = typeof recallTasks.$inferInsert;

/** Die einzelne „Erinnerung" – der Kern des Systems. */
export const recallItems = mysqlTable("recall_items", {
  id: int("id").autoincrement().primaryKey(),
  /** Besitzer (Manus OAuth openId). */
  openId: varchar("openId", { length: 64 }).notNull(),
  /** Optionale Projektzuordnung. */
  projectId: int("projectId"),
  /**
   * Art der Erinnerung – steuert Icon, Filter und KI-Aufbereitung.
   * note     = Notiz / Idee / Quick-Capture
   * lesson   = Fehler & Lessons-Learned
   * material = Material- & Werkstoffwissen
   * supplier = Lieferant / Bezugsquelle / Kontakt
   * printjob = Druckjob & Einstellungen
   */
  type: mysqlEnum("type", ["note", "lesson", "material", "supplier", "printjob"]).default("note").notNull(),
  /**
   * Triage-Status: alles Neue landet in der Inbox, bis es einsortiert
   * (filed) oder archiviert wird.
   */
  status: mysqlEnum("status", ["inbox", "filed"]).default("inbox").notNull(),
  /** Herkunft des Inhalts. */
  sourceType: mysqlEnum("sourceType", ["text", "voice", "file", "email", "photo"])
    .default("text")
    .notNull(),
  /** Verknüpfter Kontakt (Kunde/Lieferant), falls erkannt. */
  contactId: int("contactId"),
  /** Datei-Metadaten (bei sourceType = file/photo). */
  fileUrl: text("fileUrl"),
  fileName: varchar("fileName", { length: 300 }),
  fileMime: varchar("fileMime", { length: 128 }),
  fileSize: int("fileSize"),
  /** Kurzer Titel (von der KI vorgeschlagen, vom Nutzer überschreibbar). */
  title: varchar("title", { length: 300 }),
  /** Der Rohtext, so wie der Nutzer ihn erfasst hat. */
  content: text("content").notNull(),
  /** KI-Zusammenfassung in 1–2 Sätzen. */
  summary: text("summary"),
  /** KI-/Nutzer-Schlagworte (string[]). */
  tags: json("tags").$type<string[]>(),
  /** Flexible, typabhängige Strukturfelder (z. B. Druckjob-Settings). */
  meta: json("meta").$type<Record<string, unknown>>(),
  /** Vektor-Embedding (number[]) für die semantische Suche. */
  embedding: json("embedding").$type<number[]>(),
  /** Anzahl der Dimensionen + Provider, um inkompatible Embeddings zu erkennen. */
  embeddingModel: varchar("embeddingModel", { length: 64 }),
  /** Angeheftet = bleibt oben, taucht bevorzugt wieder auf. */
  pinned: boolean("pinned").default(false).notNull(),
  /** Wenn gesetzt: archiviert (aus der normalen Ansicht ausgeblendet). */
  archivedAt: timestamp("archivedAt"),
  /** Wann die Erinnerung zuletzt aktiv „aufgetaucht" ist (für Spaced-Recall). */
  lastSurfacedAt: timestamp("lastSurfacedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type RecallItem = typeof recallItems.$inferSelect;
export type InsertRecallItem = typeof recallItems.$inferInsert;