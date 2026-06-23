import type { RecallExport } from "./recall.db";

const TYPE_LABEL: Record<string, string> = {
  note: "Notiz/Idee",
  lesson: "Fehler & Lektion",
  material: "Material",
  supplier: "Lieferant",
  printjob: "Druckjob",
};

function fmtDate(value: unknown): string {
  if (!value) return "";
  const d = new Date(value as string);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

/**
 * Erzeugt einen Markdown-Export aller Projektinformationen – nach Projekt
 * gruppiert, mit Kontakten, Aufgaben und einsortierten Erinnerungen.
 * Für Datenhoheit/DSGVO: alles bleibt lesbar und portierbar.
 */
export function exportToMarkdown(data: RecallExport): string {
  const lines: string[] = [];
  lines.push(`# Recall – Projektgedächtnis`);
  lines.push("");
  lines.push(`Export vom ${fmtDate(data.exportedAt)}`);
  lines.push("");

  const contactName = (id: number | null | undefined) =>
    id == null ? null : data.contacts.find(c => c.id === id)?.name ?? null;

  const itemsByProject = new Map<number | null, typeof data.items>();
  for (const it of data.items) {
    const key = it.projectId ?? null;
    if (!itemsByProject.has(key)) itemsByProject.set(key, []);
    itemsByProject.get(key)!.push(it);
  }
  const tasksByProject = new Map<number | null, typeof data.tasks>();
  for (const t of data.tasks) {
    const key = t.projectId ?? null;
    if (!tasksByProject.has(key)) tasksByProject.set(key, []);
    tasksByProject.get(key)!.push(t);
  }

  const renderItems = (items: typeof data.items) => {
    for (const it of items) {
      lines.push(`#### ${it.title || "Notiz"}  _(${TYPE_LABEL[it.type] ?? it.type})_`);
      if (it.summary) lines.push(`> ${it.summary}`);
      lines.push("");
      lines.push(it.content);
      if (it.tags && it.tags.length) lines.push(`\nTags: ${it.tags.map(t => `#${t}`).join(" ")}`);
      if (it.fileName) lines.push(`\nDatei: ${it.fileName}${it.fileUrl ? ` (${it.fileUrl})` : ""}`);
      lines.push("");
    }
  };

  const renderTasks = (tasks: typeof data.tasks) => {
    if (tasks.length === 0) return;
    lines.push(`### Aufgaben`);
    for (const t of tasks) {
      const box = t.status === "erledigt" ? "[x]" : "[ ]";
      const due = t.dueDate ? ` (fällig ${t.dueDate})` : "";
      lines.push(`- ${box} ${t.title}${due}`);
    }
    lines.push("");
  };

  // Projekte
  for (const p of data.projects) {
    lines.push(`## ${p.name}`);
    const meta: string[] = [];
    if (p.status) meta.push(`Status: ${p.status}`);
    const cust = contactName(p.customerContactId);
    if (cust) meta.push(`Kunde: ${cust}`);
    if (p.material) meta.push(`Material: ${p.material}`);
    if (p.process) meta.push(`Verfahren: ${p.process}`);
    if (p.dueDate) meta.push(`Liefertermin: ${p.dueDate}`);
    if (meta.length) lines.push(`_${meta.join(" · ")}_`);
    if (p.description) lines.push(`\n${p.description}`);
    lines.push("");
    renderTasks(tasksByProject.get(p.id) ?? []);
    renderItems(itemsByProject.get(p.id) ?? []);
  }

  // Ohne Projekt
  const orphanItems = itemsByProject.get(null) ?? [];
  const orphanTasks = tasksByProject.get(null) ?? [];
  if (orphanItems.length || orphanTasks.length) {
    lines.push(`## Ohne Projekt`);
    lines.push("");
    renderTasks(orphanTasks);
    renderItems(orphanItems);
  }

  // Kontakte
  if (data.contacts.length) {
    lines.push(`## Kontakte`);
    for (const c of data.contacts) {
      const parts = [c.company, c.email, c.phone].filter(Boolean).join(" · ");
      lines.push(`- **${c.name}** (${c.kind})${parts ? ` – ${parts}` : ""}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}
