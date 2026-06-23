import {
  AlertTriangle,
  Boxes,
  Printer,
  StickyNote,
  Truck,
  type LucideIcon,
} from "lucide-react";

export type RecallType = "note" | "lesson" | "material" | "supplier" | "printjob";

export const RECALL_TYPE_ORDER: RecallType[] = [
  "note",
  "lesson",
  "printjob",
  "material",
  "supplier",
];

export interface RecallTypeMeta {
  label: string;
  /** Beispiel-Platzhalter für das Quick-Capture-Feld. */
  hint: string;
  icon: LucideIcon;
  /** Tailwind-Klassen für Akzentfläche (Badge/Icon-Hintergrund). */
  badgeClass: string;
  /** Tailwind-Klasse für den linken Akzentstreifen der Karte. */
  accent: string;
}

export const RECALL_TYPE_META: Record<RecallType, RecallTypeMeta> = {
  note: {
    label: "Notiz / Idee",
    hint: "Schneller Gedanke, To-do oder Idee…",
    icon: StickyNote,
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
    accent: "bg-amber-400",
  },
  lesson: {
    label: "Fehler & Lektion",
    hint: "Was ist schiefgegangen – und die Lösung…",
    icon: AlertTriangle,
    badgeClass: "bg-rose-100 text-rose-800 border-rose-200",
    accent: "bg-rose-400",
  },
  printjob: {
    label: "Druckjob & Einstellungen",
    hint: "Drucker, Material, Schichthöhe, Düse, Ergebnis…",
    icon: Printer,
    badgeClass: "bg-sky-100 text-sky-800 border-sky-200",
    accent: "bg-sky-400",
  },
  material: {
    label: "Material",
    hint: "Werkstoff, Eigenschaften, Verarbeitung…",
    icon: Boxes,
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
    accent: "bg-emerald-400",
  },
  supplier: {
    label: "Lieferant / Quelle",
    hint: "Bezugsquelle, Kontakt, Preis, Lieferzeit…",
    icon: Truck,
    badgeClass: "bg-violet-100 text-violet-800 border-violet-200",
    accent: "bg-violet-400",
  },
};

export function typeMeta(type: string): RecallTypeMeta {
  return RECALL_TYPE_META[(type as RecallType)] ?? RECALL_TYPE_META.note;
}

export function formatRelativeDate(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  const diff = Date.now() - d.getTime();
  const day = 1000 * 60 * 60 * 24;
  if (diff < day) return "heute";
  if (diff < 2 * day) return "gestern";
  if (diff < 7 * day) return `vor ${Math.floor(diff / day)} Tagen`;
  return d.toLocaleDateString("de-DE", { day: "2-digit", month: "short", year: "numeric" });
}
