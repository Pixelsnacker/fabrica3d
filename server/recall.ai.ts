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
