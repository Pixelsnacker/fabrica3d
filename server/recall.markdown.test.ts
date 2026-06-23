import { describe, expect, it } from "vitest";
import { exportToMarkdown } from "./recall.markdown";
import type { RecallExport } from "./recall.db";

function makeExport(): RecallExport {
  const now = new Date("2026-06-01T10:00:00Z");
  return {
    version: 2,
    exportedAt: now.toISOString(),
    contacts: [
      {
        id: 1,
        openId: "u1",
        name: "Müller GmbH",
        kind: "kunde",
        company: "Müller GmbH",
        email: "info@mueller.de",
        phone: null,
        notes: null,
        createdAt: now,
        updatedAt: now,
      } as RecallExport["contacts"][number],
    ],
    projects: [
      {
        id: 10,
        openId: "u1",
        name: "Bachneunauge-Modell",
        description: "Museumsmodell für die Ausstellung",
        color: null,
        status: "produktion",
        customerContactId: 1,
        material: "PA12",
        process: "SLS",
        dueDate: "2026-07-01",
        summaryCache: null,
        summaryUpdatedAt: null,
        createdAt: now,
        updatedAt: now,
      } as RecallExport["projects"][number],
    ],
    items: [
      {
        id: 100,
        openId: "u1",
        projectId: 10,
        contactId: null,
        type: "printjob",
        status: "filed",
        sourceType: "text",
        fileUrl: null,
        fileName: null,
        fileMime: null,
        fileSize: null,
        title: "SLS-Druck PA12",
        content: "PA12, 0,1 mm, Oberfläche gestrahlt.",
        summary: "Erfolgreicher SLS-Druck.",
        tags: ["pa12", "sls"],
        meta: null,
        embedding: null,
        embeddingModel: null,
        pinned: false,
        archivedAt: null,
        lastSurfacedAt: null,
        createdAt: now,
        updatedAt: now,
      } as RecallExport["items"][number],
    ],
    tasks: [
      {
        id: 1000,
        openId: "u1",
        projectId: 10,
        sourceItemId: 100,
        title: "Angebot vorbereiten",
        status: "offen",
        dueDate: "2026-06-20",
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      } as RecallExport["tasks"][number],
    ],
  };
}

describe("exportToMarkdown", () => {
  const md = exportToMarkdown(makeExport());

  it("enthält Projekt, Metadaten und Kunde", () => {
    expect(md).toContain("## Bachneunauge-Modell");
    expect(md).toContain("Material: PA12");
    expect(md).toContain("Verfahren: SLS");
    expect(md).toContain("Kunde: Müller GmbH");
  });

  it("rendert Aufgaben als Checkliste mit Fälligkeit", () => {
    expect(md).toContain("- [ ] Angebot vorbereiten (fällig 2026-06-20)");
  });

  it("listet einsortierte Erinnerungen und Tags", () => {
    expect(md).toContain("SLS-Druck PA12");
    expect(md).toContain("#pa12");
  });

  it("führt Kontakte auf", () => {
    expect(md).toContain("## Kontakte");
    expect(md).toContain("**Müller GmbH** (kunde)");
  });
});
