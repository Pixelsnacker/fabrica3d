// ──────────────────────────────────────────────────────────────────────────
// Produktdatenblatt – Datenmodell & Supabase-Store (Lovable-Schema 1:1)
// Quelle der Wahrheit: gemeinsame Lovable-Supabase (Projekt couqdypfudqvqtmwfupo).
// ──────────────────────────────────────────────────────────────────────────
import { dsSupabase as sb } from "./supabase";

export type Lang = "de" | "en" | "pl" | "fr";

export interface FeatureGroup {
  title: string;
  items: string[];
}
export interface TechData {
  columns: string[];
  rows: string[][];
}

export type DatasheetStatus = "entwurf" | "pruefung" | "freigegeben" | "archiviert";
export const STATUS_LABEL: Record<DatasheetStatus, string> = {
  entwurf: "Entwurf",
  pruefung: "In Prüfung",
  freigegeben: "Freigegeben",
  archiviert: "Archiviert",
};

export interface Datasheet {
  id: string;
  slug: string;
  prospekt_nr: string | null;
  prospekt_datum: string | null;
  product_name: string;
  subtitle: string | null;
  description: string | null;
  image_url: string | null;
  image_zoom: number;
  image_offset_x: number;
  image_offset_y: number;
  features: FeatureGroup[];
  tech_data: TechData;
  note_text: string;
  status: DatasheetStatus;
  product_group_id: string | null;
  created_by: string | null;
  last_edited_by: string | null;
  published_at: string | null;
  published_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductGroup {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
}
export interface Company {
  id: string;
  name: string;
  website: string | null;
  email: string | null;
}
export interface Plant {
  id: string;
  name: string;
  address_line1: string | null;
  postal_code: string | null;
  city: string | null;
  phone: string | null;
  sort_order: number;
}

/** Übersetzbare Felder pro Sprache. */
export interface TranslatableFields {
  product_name: string;
  subtitle: string | null;
  description: string | null;
  features: FeatureGroup[];
  tech_data: TechData;
  note_text: string;
}
export interface DatasheetTranslation extends TranslatableFields {
  id: string;
  datasheet_id: string;
  lang: Lang;
}

export const DEFAULT_NOTE =
  "Die Angaben in mm, g und ml sind Circaangaben. Weitere Produktinformationen erhalten Sie auf Anfrage. Dieses Datenblatt stellt nicht alle Variationsmöglichkeiten dar, sondern gibt Ihnen eine erste Übersicht der möglichen Varianten.";

export function emptyDatasheet(): Omit<
  Datasheet,
  "id" | "created_at" | "updated_at" | "status" | "created_by" | "last_edited_by" | "published_at" | "published_by"
> {
  return {
    product_group_id: null,
    slug: "",
    prospekt_nr: "",
    prospekt_datum: new Intl.DateTimeFormat("de-DE", { month: "2-digit", year: "numeric" })
      .format(new Date())
      .replace(".", "/"),
    product_name: "",
    subtitle: "",
    description: "",
    image_url: null,
    image_zoom: 1,
    image_offset_x: 0,
    image_offset_y: 0,
    features: [
      { title: "MATERIAL", items: [""] },
      { title: "FARBE", items: [""] },
      { title: "AUSFÜHRUNG", items: [""] },
      { title: "VARIANTEN", items: [""] },
      { title: "PACKWEISE", items: [""] },
    ],
    tech_data: { columns: ["Typ", "Wert"], rows: [["", ""]] },
    note_text: DEFAULT_NOTE,
  };
}

export function makeSlug(input: string): string {
  return input
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80);
}

export function extractFields(d: Datasheet): TranslatableFields {
  return {
    product_name: d.product_name,
    subtitle: d.subtitle,
    description: d.description,
    features: d.features,
    tech_data: d.tech_data,
    note_text: d.note_text,
  };
}

/** Datenblatt für eine Sprache rendern: DE = Basis, sonst Übersetzung mit DE-Fallback. */
export function mergeForLang(
  d: Datasheet,
  translations: Partial<Record<Lang, TranslatableFields | null>>,
  lang: Lang,
): Datasheet {
  if (lang === "de") return d;
  const tr = translations[lang];
  if (!tr) return d;
  return {
    ...d,
    product_name: tr.product_name || d.product_name,
    subtitle: tr.subtitle ?? d.subtitle,
    description: tr.description ?? d.description,
    features: tr.features?.length ? tr.features : d.features,
    tech_data: tr.tech_data?.columns?.length ? tr.tech_data : d.tech_data,
    note_text: tr.note_text || d.note_text,
  };
}

// ── Supabase-Queries ─────────────────────────────────────────────────────────
export interface DatasheetListRow {
  id: string;
  slug: string;
  product_name: string;
  prospekt_nr: string | null;
  status: DatasheetStatus;
  updated_at: string;
}

export async function listDatasheets(): Promise<DatasheetListRow[]> {
  const { data, error } = await sb
    .from("datasheets")
    .select("id, slug, product_name, prospekt_nr, status, updated_at")
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data as DatasheetListRow[] | null) ?? [];
}

export async function getDatasheet(id: string): Promise<Datasheet | null> {
  const { data, error } = await sb.from("datasheets").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as Datasheet | null) ?? null;
}

export async function getDatasheetBySlug(slug: string): Promise<Datasheet | null> {
  const { data, error } = await sb.from("datasheets").select("*").eq("slug", slug).maybeSingle();
  if (error) throw error;
  return (data as Datasheet | null) ?? null;
}

export async function getTranslations(
  datasheetId: string,
): Promise<Partial<Record<Lang, TranslatableFields>>> {
  const { data } = await sb.from("datasheet_translations").select("*").eq("datasheet_id", datasheetId);
  const map: Partial<Record<Lang, TranslatableFields>> = {};
  ((data as DatasheetTranslation[] | null) ?? []).forEach((t) => {
    map[t.lang] = {
      product_name: t.product_name,
      subtitle: t.subtitle,
      description: t.description,
      features: t.features,
      tech_data: t.tech_data,
      note_text: t.note_text,
    };
  });
  return map;
}

export async function createDatasheet(): Promise<Datasheet> {
  const draft = emptyDatasheet();
  const slug = `entwurf-${Date.now()}`;
  const { data, error } = await sb
    .from("datasheets")
    .insert({ ...draft, slug, features: draft.features as never, tech_data: draft.tech_data as never })
    .select()
    .maybeSingle();
  if (error || !data) throw error ?? new Error("Konnte nicht angelegt werden");
  return data as unknown as Datasheet;
}

export async function saveDatasheet(state: Datasheet): Promise<Datasheet> {
  const slug =
    state.slug?.trim() ||
    makeSlug(`${state.product_name}-${state.prospekt_nr ?? ""}`) ||
    crypto.randomUUID();
  const payload = {
    slug,
    prospekt_nr: state.prospekt_nr,
    prospekt_datum: state.prospekt_datum,
    product_name: state.product_name,
    subtitle: state.subtitle,
    description: state.description,
    image_url: state.image_url,
    image_zoom: state.image_zoom,
    image_offset_x: state.image_offset_x,
    image_offset_y: state.image_offset_y,
    features: state.features as unknown as never,
    tech_data: state.tech_data as unknown as never,
    note_text: state.note_text,
    product_group_id: state.product_group_id,
  };
  const { data, error } = await sb
    .from("datasheets")
    .update(payload)
    .eq("id", state.id)
    .select()
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as Datasheet) ?? state;
}

export async function setStatus(id: string, next: DatasheetStatus): Promise<void> {
  const patch: Record<string, unknown> = { status: next };
  if (next === "freigegeben") patch.published_at = new Date().toISOString();
  const { error } = await sb.from("datasheets").update(patch).eq("id", id);
  if (error) throw error;
}

export async function removeDatasheet(id: string): Promise<void> {
  const { error } = await sb.from("datasheets").delete().eq("id", id);
  if (error) throw error;
}

export async function uploadImage(file: File): Promise<string> {
  const ext = file.name.split(".").pop() ?? "jpg";
  const path = `${crypto.randomUUID()}.${ext}`;
  const { error } = await sb.storage
    .from("product-images")
    .upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
  if (error) throw error;
  return sb.storage.from("product-images").getPublicUrl(path).data.publicUrl;
}

export async function loadStammdaten(): Promise<{ company: Company | null; plants: Plant[] }> {
  const [c, p] = await Promise.all([
    sb.from("companies").select("*").limit(1).maybeSingle(),
    sb.from("plants").select("*").order("sort_order"),
  ]);
  return {
    company: (c.data as Company | null) ?? null,
    plants: (p.data as Plant[] | null) ?? [],
  };
}

export async function loadProductGroups(): Promise<ProductGroup[]> {
  const { data } = await sb.from("product_groups").select("*").order("sort_order");
  return (data as ProductGroup[] | null) ?? [];
}

/** KI-Auto-Übersetzung (DE → EN/PL/FR) via Lovable Edge Function; gibt neue Map zurück. */
export async function autoTranslate(
  datasheetId: string,
  source: TranslatableFields,
): Promise<Partial<Record<Lang, TranslatableFields>>> {
  const { error } = await sb.functions.invoke("translate-datasheet", {
    body: { datasheet_id: datasheetId, source },
  });
  if (error) throw error;
  return getTranslations(datasheetId);
}
