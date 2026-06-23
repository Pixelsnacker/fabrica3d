# Recall – Semantisches Projektgedächtnis

Ein KI-gestütztes „Second Brain" für 3D-Druck, Fertigung und Projektorganisation –
inspiriert von Recall.ai, aber projektbezogen und bewusst **ADS/ADHS-freundlich**:
einfach reinwerfen, die KI sortiert ein, alles bleibt semantisch wiederfindbar.

Erreichbar unter **`/recall`** (login-geschützt, internes Werkzeug).

Leitsatz: *„Du musst dein System nicht perfekt pflegen. Das System hilft dir,
trotzdem den Überblick zu behalten."*

---

## Architektur

| Schicht | Umsetzung |
|---|---|
| Frontend | React 19, wouter, shadcn/ui, Tailwind (`client/src/pages/Recall.tsx`, `client/src/pages/recall/sections.tsx`) |
| API | tRPC (`server/routers/recall.ts`) |
| Datenhaltung | MySQL via Drizzle (`drizzle/schema.ts`: `recall_items`, `recall_projects`, `recall_contacts`, `recall_tasks`) |
| Vektor-Suche | Embeddings + Cosine/Hybrid-Score **in der Anwendung** (`server/_core/embeddings.ts`) |
| KI | Forge-LLM (OpenAI-kompatibel), `server/recall.ai.ts` |
| Dateiablage | Storage-Proxy (S3-kompatibel), `server/storage.ts` |
| Auth | bestehende Manus-OAuth (jede Zeile ist über `openId` einem Nutzer zugeordnet) |

### Warum Embeddings in der App statt dedizierter Vektor-DB?

Für ein persönliches/Team-Gedächtnis ist die Datenmenge moderat. Embeddings werden
als JSON in MySQL gespeichert; die Suche lädt die aktiven Einträge des Nutzers und
berechnet einen **Hybrid-Score** (75 % semantische Cosine-Ähnlichkeit + 25 %
lexikalische Überlappung). Das ist robust, braucht **keine zusätzliche Infrastruktur**
und degradiert sauber, wenn kein Embedding-Dienst erreichbar ist (lokaler Lexikal-Fallback).

> Skalierung: Sobald die Datenmengen groß werden, lässt sich die Suchschicht in
> `server/_core/embeddings.ts` / `server/recall.db.ts` gegen **pgvector / Qdrant /
> Weaviate** austauschen, ohne das Datenmodell oder die API zu ändern.

---

## Funktionen (aktueller Stand)

- **Quick-Capture**: große Eingabebox, Datei-Upload (Drag & Drop), Spracheingabe (Web-Speech-API)
- **KI-Aufbereitung**: Auto-Titel, Zusammenfassung, Schlagworte, Typ-Erkennung, strukturierte Felder
- **Semantische Suche** über alle Einträge (Bedeutung statt Stichwort)
- **Inbox-Prinzip**: alles Neue landet in der Inbox; KI-Triage schlägt Projekt, Kontakt,
  Aufgaben und fehlende Angaben vor – der Nutzer bestätigt nur
- **Projekte** mit Status, Material/Verfahren/Termin, **automatischer KI-Zusammenfassung**
  (Stand, letzte Entscheidung, offene Fragen, nächste Schritte, Risiken, fehlende Infos)
  und **Projekt-Chat** (RAG, nur über die Projektinhalte)
- **Aufgaben** mit Projektbezug und „Heute wichtig"
- **Kontakte** (Kunden / Lieferanten / Ansprechpartner)
- **Globales „Fragen"** (RAG mit Quellenangabe)
- **Wieder-Auftauchen** (Spaced-Recall) – ADS-Kern: nichts geht verloren
- **3D-Druck-Fachlogik**: Material, Verfahren, Toleranzen, Befestigungslöcher … und
  Erkennung fehlender Angaben (Material/Stückzahl/Maße/Termin/Datei/Oberfläche)
- **Datenhoheit / DSGVO**: Export als **JSON** und **Markdown**, Import,
  **Google-Drive-Sync** (app-eigener Ordner, rein clientseitig)

---

## Konfiguration (Umgebungsvariablen)

| Variable | Zweck | Default |
|---|---|---|
| `DATABASE_URL` | MySQL-Verbindung (Pflicht für Recall) | – |
| `BUILT_IN_FORGE_API_URL` / `BUILT_IN_FORGE_API_KEY` | LLM + Embeddings + Storage | – |
| `EMBEDDING_MODEL` | Embedding-Modell am OpenAI-kompatiblen Endpoint | `text-embedding-3-small` |
| `VITE_GOOGLE_CLIENT_ID` | aktiviert den Google-Drive-Sync (OAuth-Client-ID, Typ „Web", Scope `drive.appdata`) | – (deaktiviert) |

Ist kein Embedding-Endpoint erreichbar, nutzt die Suche automatisch ein lokales,
deterministisches Lexikal-Embedding – sie bleibt also immer funktionsfähig.

### Migration

Neue Tabellen liegen als Drizzle-Migrationen in `drizzle/0003_*.sql` und `drizzle/0004_*.sql`.
Einspielen mit:

```bash
pnpm db:push
```

---

## Roadmap (aus der vollständigen Spezifikation)

Bereits umgesetzt (MVP): Login, Inbox, Datei-Upload, Texteinwurf, Projektanlage,
automatische Projektzuordnung, Vektor-Embedding, semantische Suche, Projekt-Chat,
automatische Zusammenfassung, Aufgaben-Vorschläge, Export (JSON/Markdown).

Spätere Ausbaustufen (bewusst noch nicht enthalten):

- **OCR** für PDFs/Bilder & **Speech-to-Text** serverseitig (aktuell: Browser-Spracheingabe;
  Dateien werden abgelegt + per Dateiname/Notiz indexiert, noch ohne Inhaltsextraktion)
- **Hintergrund-Queue** für Datei-Analyse und Chunking großer Dokumente
- **CAD-Vorschau / Versionierung** für STL/STEP/OBJ
- **Angebots-/Kalkulationsmodul** (bestehender `/kalkulator` lässt sich anbinden)
- **Integrationen**: Gmail-Import, WhatsApp-Import, Kalender
- **Self-/EU-Hosting**: Austausch der Vektor-Schicht gegen pgvector/Qdrant; Datenmodell bleibt gleich
