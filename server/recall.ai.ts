import { invokeLLM } from "./_core/llm";

export type RecallType = "note" | "lesson" | "material" | "supplier" | "printjob";

export const RECALL_TYPES: RecallType[] = [
  "note",
  "lesson",
  "material",
  "supplier",
  "printjob",
];

export type EnrichedItem = {
  title: string;
  summary: string;
  tags: string[];
  type: RecallType;
  meta: Record<string, string>;
};

const SYSTEM_PROMPT = `Du bist ein Assistent für ein Wissens-/Gedächtnissystem ("Recall") eines deutschen 3D-Druck- und Fertigungsbetriebs. Die Nutzer erfassen mit wenig Reibung kurze Notizen. Deine Aufgabe: jede Notiz sauberer aufbereiten, damit sie später leicht wiederfindbar ist.

Bestimme:
- type: die passende Kategorie
  - "note"     = allgemeine Notiz, Idee, To-do, Gedanke
  - "lesson"   = Fehler, Problem und/oder Lösung, Lessons-Learned ("nicht nochmal so machen")
  - "material" = Wissen zu einem Werkstoff/Material/Filament (Eigenschaften, Verarbeitung)
  - "supplier" = Lieferant, Bezugsquelle, Kontakt, Händler, Preisquelle
  - "printjob" = konkreter Druckauftrag mit Einstellungen (Drucker, Material, Schichthöhe, Düse, Ergebnis)
- title: prägnanter Titel, max. 80 Zeichen, kein Punkt am Ende
- summary: 1–2 knappe Sätze, die den Kern festhalten (Deutsch)
- tags: 3–7 kurze, kleingeschriebene Schlagworte (einzelne Begriffe, keine Sätze)
- meta: optionale strukturierte Schlüssel-Wert-Felder, nur wenn im Text vorhanden. Sinnvolle Schlüssel je nach Typ:
  - printjob: drucker, material, schichthoehe, duese, infill, ergebnis
  - material: hersteller, eigenschaften, drucktemperatur, anwendung
  - supplier: firma, kontakt, website, preis, lieferzeit
  - lesson: problem, ursache, loesung
  Erfinde keine Werte. Lass meta leer ({}), wenn nichts Passendes im Text steht.

Antworte ausschließlich mit validem JSON nach dem vorgegebenen Schema.`;

const responseSchema = {
  type: "object",
  properties: {
    type: { type: "string", enum: RECALL_TYPES },
    title: { type: "string" },
    summary: { type: "string" },
    tags: { type: "array", items: { type: "string" } },
    meta: {
      type: "object",
      additionalProperties: { type: "string" },
    },
  },
  required: ["type", "title", "summary", "tags", "meta"],
  additionalProperties: false,
} as const;

function fallbackEnrich(content: string, typeHint?: RecallType): EnrichedItem {
  const firstLine = content.trim().split(/\r?\n/)[0] ?? "";
  const title = firstLine.slice(0, 80) || "Notiz";
  const words = content
    .toLowerCase()
    .replace(/[^0-9a-zà-öø-ÿ\s]/g, " ")
    .split(/\s+/)
    .filter(w => w.length > 4);
  const tags = Array.from(new Set(words)).slice(0, 5);
  return {
    title,
    summary: content.trim().slice(0, 200),
    tags,
    type: typeHint ?? "note",
    meta: {},
  };
}

/**
 * Reichert eine Roh-Notiz per LLM an (Titel, Zusammenfassung, Tags, Typ, meta).
 * Schlägt der Aufruf fehl, wird ein einfacher lokaler Fallback geliefert –
 * Speichern soll nie an der KI scheitern.
 */
export async function enrichItem(
  content: string,
  typeHint?: RecallType
): Promise<EnrichedItem> {
  const clean = content.trim();
  if (!clean) return fallbackEnrich(clean, typeHint);

  try {
    const hint = typeHint
      ? `\n\nHinweis des Nutzers zur Kategorie: "${typeHint}". Übernimm sie, außer der Text passt eindeutig nicht dazu.`
      : "";
    const res = await invokeLLM({
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Notiz:\n"""\n${clean}\n"""${hint}` },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "recall_enrichment",
          strict: true,
          schema: responseSchema as unknown as Record<string, unknown>,
        },
      },
    });

    const raw = res.choices?.[0]?.message?.content;
    const text = typeof raw === "string" ? raw : JSON.stringify(raw);
    const parsed = JSON.parse(text) as Partial<EnrichedItem>;

    const type =
      parsed.type && RECALL_TYPES.includes(parsed.type)
        ? parsed.type
        : typeHint ?? "note";

    return {
      title: (parsed.title || "").trim().slice(0, 120) || fallbackEnrich(clean, type).title,
      summary: (parsed.summary || "").trim() || clean.slice(0, 200),
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.map(t => String(t).toLowerCase().trim()).filter(Boolean).slice(0, 8)
        : [],
      type,
      meta:
        parsed.meta && typeof parsed.meta === "object"
          ? Object.fromEntries(
              Object.entries(parsed.meta)
                .filter(([, v]) => v != null && String(v).trim() !== "")
                .map(([k, v]) => [k, String(v)])
            )
          : {},
    };
  } catch {
    return fallbackEnrich(clean, typeHint);
  }
}

// ---------------------------------------------------------------------------
// Inbox-Triage: Routing-Vorschlag für einen neuen Inhalt
// ---------------------------------------------------------------------------
export type RoutingSuggestion = {
  /** Passt am besten zu diesem bestehenden Projekt (oder null). */
  projectId: number | null;
  /** Falls kein Projekt passt: Vorschlag für einen neuen Projektnamen. */
  newProjectName: string | null;
  /** Erkannter Kunde/Lieferant (Name), falls vorhanden. */
  contactName: string | null;
  type: RecallType;
  /** Vorgeschlagene Aufgaben (kurze Imperative). */
  tasks: string[];
  /** Fehlende, für ein Angebot/Produktion wichtige Angaben. */
  missingInfo: string[];
  /** Kurze, ruhige Einordnung in einem Satz. */
  rationale: string;
};

const ROUTING_SCHEMA = {
  type: "object",
  properties: {
    projectId: { type: ["integer", "null"] },
    newProjectName: { type: ["string", "null"] },
    contactName: { type: ["string", "null"] },
    type: { type: "string", enum: RECALL_TYPES },
    tasks: { type: "array", items: { type: "string" } },
    missingInfo: { type: "array", items: { type: "string" } },
    rationale: { type: "string" },
  },
  required: ["projectId", "newProjectName", "contactName", "type", "tasks", "missingInfo", "rationale"],
  additionalProperties: false,
} as const;

const DOMAIN_HINT = `Fachkontext 3D-Druck/Fertigung. Wichtige Felder: Material (PLA, PETG, TPU, ABS, ASA, PA12, PA12 GF/CF, Resin, Edelstahl, Aluminium, Bronze …), Verfahren (FDM, SLS, SLA/DLP, MJF, SLM, CNC, Guss, Nachbearbeitung), Farbe, Oberfläche, Stückzahl, Liefertermin, Bauteilgröße, Wandstärke, Infill, Toleranzen, Nachbearbeitung, Gewinde, Befestigungslöcher, technische Risiken.
Typische fehlende Angaben: Material, Stückzahl, Maße/Toleranzen, Liefertermin, Datei (STL/STEP), Oberfläche, widersprüchliche Kundenvorgaben.`;

/**
 * Schlägt vor, wie ein Inbox-Inhalt einsortiert werden soll: Projektzuordnung,
 * Kontakt, Aufgaben und fehlende Angaben. Reiner Vorschlag – der Nutzer bestätigt.
 */
export async function suggestRouting(
  content: string,
  projects: Array<{ id: number; name: string }>
): Promise<RoutingSuggestion> {
  const fallback: RoutingSuggestion = {
    projectId: null,
    newProjectName: null,
    contactName: null,
    type: "note",
    tasks: [],
    missingInfo: [],
    rationale: "Automatische Einordnung gerade nicht verfügbar.",
  };
  const clean = content.trim();
  if (!clean) return fallback;

  const projectList =
    projects.length > 0
      ? projects.map(p => `- id ${p.id}: ${p.name}`).join("\n")
      : "(noch keine Projekte vorhanden)";

  try {
    const res = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `Du bist die Triage-Logik einer Inbox für einen 3D-Druck-/Fertigungsbetrieb. Ordne neue Inhalte ruhig und hilfreich ein. ${DOMAIN_HINT}

Regeln:
- Wähle projectId NUR aus der Liste bestehender Projekte, wenn es klar passt; sonst null.
- Wenn es offensichtlich ein neues Vorhaben ist, schlage einen knappen newProjectName vor; sonst null.
- contactName: erkannter Kunde/Lieferant/Ansprechpartner oder null.
- tasks: 0–4 konkrete, kurze To-dos im Imperativ (z. B. "Angebot vorbereiten").
- missingInfo: fehlende, für Angebot/Produktion wichtige Angaben.
- rationale: ein ruhiger Satz, der die Einordnung erklärt.
Antworte ausschließlich als JSON nach Schema.`,
        },
        {
          role: "user",
          content: `Bestehende Projekte:\n${projectList}\n\nNeuer Inhalt:\n"""\n${clean}\n"""`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "routing_suggestion",
          strict: true,
          schema: ROUTING_SCHEMA as unknown as Record<string, unknown>,
        },
      },
    });
    const raw = res.choices?.[0]?.message?.content;
    const text = typeof raw === "string" ? raw : JSON.stringify(raw);
    const parsed = JSON.parse(text) as Partial<RoutingSuggestion>;
    const validProjectId =
      typeof parsed.projectId === "number" &&
      projects.some(p => p.id === parsed.projectId)
        ? parsed.projectId
        : null;
    return {
      projectId: validProjectId,
      newProjectName: parsed.newProjectName?.toString().trim() || null,
      contactName: parsed.contactName?.toString().trim() || null,
      type: parsed.type && RECALL_TYPES.includes(parsed.type) ? parsed.type : "note",
      tasks: Array.isArray(parsed.tasks)
        ? parsed.tasks.map(t => String(t).trim()).filter(Boolean).slice(0, 5)
        : [],
      missingInfo: Array.isArray(parsed.missingInfo)
        ? parsed.missingInfo.map(t => String(t).trim()).filter(Boolean).slice(0, 6)
        : [],
      rationale: parsed.rationale?.toString().trim() || "",
    };
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// Aufgaben aus einem Inhalt extrahieren
// ---------------------------------------------------------------------------
export async function extractTasks(content: string): Promise<string[]> {
  const clean = content.trim();
  if (!clean) return [];
  try {
    const res = await invokeLLM({
      messages: [
        {
          role: "system",
          content:
            "Extrahiere konkrete, umsetzbare Aufgaben (To-dos) aus dem Text eines 3D-Druck-Betriebs. Kurze Imperative, jeweils eine Aufgabe. Wenn keine Aufgabe enthalten ist, leeres Array. Antworte als JSON.",
        },
        { role: "user", content: clean },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "tasks",
          strict: true,
          schema: {
            type: "object",
            properties: { tasks: { type: "array", items: { type: "string" } } },
            required: ["tasks"],
            additionalProperties: false,
          },
        },
      },
    });
    const raw = res.choices?.[0]?.message?.content;
    const text = typeof raw === "string" ? raw : JSON.stringify(raw);
    const parsed = JSON.parse(text) as { tasks?: string[] };
    return Array.isArray(parsed.tasks)
      ? parsed.tasks.map(t => String(t).trim()).filter(Boolean).slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Projekt-Zusammenfassung (strukturierte Bereiche)
// ---------------------------------------------------------------------------
export type ProjectSummary = {
  kurzbeschreibung: string;
  aktuellerStand: string;
  letzteEntscheidung: string;
  offeneFragen: string[];
  naechsteSchritte: string[];
  risiken: string[];
  fehlendeInfos: string[];
};

const PROJECT_SUMMARY_SCHEMA = {
  type: "object",
  properties: {
    kurzbeschreibung: { type: "string" },
    aktuellerStand: { type: "string" },
    letzteEntscheidung: { type: "string" },
    offeneFragen: { type: "array", items: { type: "string" } },
    naechsteSchritte: { type: "array", items: { type: "string" } },
    risiken: { type: "array", items: { type: "string" } },
    fehlendeInfos: { type: "array", items: { type: "string" } },
  },
  required: [
    "kurzbeschreibung",
    "aktuellerStand",
    "letzteEntscheidung",
    "offeneFragen",
    "naechsteSchritte",
    "risiken",
    "fehlendeInfos",
  ],
  additionalProperties: false,
} as const;

const EMPTY_SUMMARY: ProjectSummary = {
  kurzbeschreibung: "",
  aktuellerStand: "Noch keine Informationen erfasst.",
  letzteEntscheidung: "",
  offeneFragen: [],
  naechsteSchritte: [],
  risiken: [],
  fehlendeInfos: [],
};

export async function summarizeProject(input: {
  projectName: string;
  items: Array<{ type: string; title: string; content: string; createdAt: string }>;
  openTasks: string[];
}): Promise<ProjectSummary> {
  if (input.items.length === 0 && input.openTasks.length === 0) {
    return { ...EMPTY_SUMMARY, kurzbeschreibung: input.projectName };
  }
  const itemsBlock = input.items
    .map(i => `[${i.type} · ${i.createdAt}] ${i.title}\n${i.content}`)
    .join("\n\n---\n\n");
  const tasksBlock = input.openTasks.length
    ? `\n\nOffene Aufgaben:\n- ${input.openTasks.join("\n- ")}`
    : "";

  try {
    const res = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `Du fasst ein Projekt eines 3D-Druck-/Fertigungsbetriebs ruhig und konkret zusammen. ${DOMAIN_HINT}
Erzeuge die strukturierten Bereiche knapp und faktenbasiert auf Deutsch. Erfinde nichts. Antworte als JSON nach Schema.`,
        },
        {
          role: "user",
          content: `Projekt: ${input.projectName}\n\nErfasste Inhalte:\n${itemsBlock}${tasksBlock}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "project_summary",
          strict: true,
          schema: PROJECT_SUMMARY_SCHEMA as unknown as Record<string, unknown>,
        },
      },
    });
    const raw = res.choices?.[0]?.message?.content;
    const text = typeof raw === "string" ? raw : JSON.stringify(raw);
    const parsed = JSON.parse(text) as Partial<ProjectSummary>;
    const arr = (v: unknown): string[] =>
      Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : [];
    return {
      kurzbeschreibung: parsed.kurzbeschreibung?.toString().trim() || input.projectName,
      aktuellerStand: parsed.aktuellerStand?.toString().trim() || "",
      letzteEntscheidung: parsed.letzteEntscheidung?.toString().trim() || "",
      offeneFragen: arr(parsed.offeneFragen),
      naechsteSchritte: arr(parsed.naechsteSchritte),
      risiken: arr(parsed.risiken),
      fehlendeInfos: arr(parsed.fehlendeInfos),
    };
  } catch {
    return { ...EMPTY_SUMMARY, kurzbeschreibung: input.projectName };
  }
}

/**
 * RAG-Antwort: beantwortet eine Frage auf Basis der übergebenen Erinnerungen.
 * Gibt zusätzlich die genutzten Quellen-IDs zurück.
 */
export async function answerFromContext(
  question: string,
  context: Array<{ id: number; title: string; content: string; type: string }>
): Promise<string> {
  if (context.length === 0) {
    return "Dazu habe ich noch keine Erinnerung gespeichert. Erfasse zuerst ein paar Notizen, dann kann ich darauf antworten.";
  }

  const contextBlock = context
    .map(
      c =>
        `[#${c.id} · ${c.type}] ${c.title || ""}\n${c.content}`
    )
    .join("\n\n---\n\n");

  try {
    const res = await invokeLLM({
      messages: [
        {
          role: "system",
          content:
            "Du beantwortest Fragen ausschließlich auf Basis der bereitgestellten Erinnerungen eines 3D-Druck-Betriebs. Antworte knapp, konkret und auf Deutsch. Verweise auf relevante Einträge mit ihrer Nummer in eckigen Klammern, z. B. [#12]. Wenn die Antwort nicht aus den Erinnerungen hervorgeht, sage das ehrlich.",
        },
        {
          role: "user",
          content: `Erinnerungen:\n${contextBlock}\n\nFrage: ${question}`,
        },
      ],
    });
    const raw = res.choices?.[0]?.message?.content;
    const text = typeof raw === "string" ? raw : JSON.stringify(raw);
    return text.trim() || "Ich konnte keine Antwort formulieren.";
  } catch {
    return "Die KI-Antwort ist gerade nicht verfügbar. Die unten gezeigten Treffer sind aber relevant zu deiner Frage.";
  }
}
