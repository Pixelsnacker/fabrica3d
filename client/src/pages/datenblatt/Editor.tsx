import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useRoute } from "wouter";
import {
  ArrowLeft, Save, Download, Eye, Send, Plus, Trash2, Upload, X, Link as LinkIcon,
  Archive, CheckCircle2, RotateCcw, Languages,
} from "lucide-react";
import {
  Datasheet, DatasheetStatus, STATUS_LABEL, ProductGroup, Company, Plant,
  TranslatableFields, FeatureGroup,
  getDatasheet, getTranslations, saveDatasheet, setStatus, uploadImage,
  loadStammdaten, loadProductGroups, autoTranslate, extractFields,
} from "./data";
import { LANGS, type Lang } from "./i18n";
import { DatasheetA4 } from "./DatasheetA4";

const BLUE = "#2563eb";
const A4_W = 793.7;
const A4_H = 1122.5;

function skeleton(base: TranslatableFields): TranslatableFields {
  return {
    product_name: "",
    subtitle: "",
    description: "",
    features: base.features.map((g) => ({ title: g.title, items: g.items.map(() => "") })),
    tech_data: { columns: base.tech_data.columns.map(() => ""), rows: base.tech_data.rows.map((r) => r.map(() => "")) },
    note_text: "",
  };
}

export default function Editor() {
  const [, params] = useRoute("/datenblatt/:id");
  const [, setLocation] = useLocation();
  const id = params?.id ?? "";

  const [state, setState] = useState<Datasheet | null>(null);
  const [translations, setTranslations] = useState<Partial<Record<Lang, TranslatableFields>>>({});
  const [lang, setLang] = useState<Lang>("de");
  const [company, setCompany] = useState<Company | null>(null);
  const [plants, setPlants] = useState<Plant[]>([]);
  const [groups, setGroups] = useState<ProductGroup[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Laden
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [d, tr, st, gr] = await Promise.all([
          getDatasheet(id),
          getTranslations(id),
          loadStammdaten(),
          loadProductGroups(),
        ]);
        if (!active) return;
        if (!d) { setLocation("/datenblatt"); return; }
        setState(d);
        setTranslations(tr);
        setCompany(st.company);
        setPlants(st.plants);
        setGroups(gr);
      } catch (e) {
        if (active) setError((e as Error).message);
      }
    })();
    return () => { active = false; };
  }, [id, setLocation]);

  useEffect(() => {
    const after = () => document.body.classList.remove("ds-printing");
    window.addEventListener("afterprint", after);
    return () => window.removeEventListener("afterprint", after);
  }, []);

  // Aktive (übersetzbare) Felder
  const activeFields: TranslatableFields | null = useMemo(() => {
    if (!state) return null;
    if (lang === "de") return extractFields(state);
    return translations[lang] ?? skeleton(extractFields(state));
  }, [state, translations, lang]);

  const setFields = (updater: (p: TranslatableFields) => TranslatableFields) => {
    setDirty(true);
    if (!state) return;
    if (lang === "de") {
      setState((s) => (s ? { ...s, ...updater(extractFields(s)) } : s));
    } else {
      setTranslations((t) => {
        const cur = t[lang] ?? skeleton(extractFields(state));
        return { ...t, [lang]: updater(cur) };
      });
    }
  };

  // Nicht-übersetzbare Felder (immer am DE-State)
  const update = <K extends keyof Datasheet>(key: K, value: Datasheet[K]) => {
    setDirty(true);
    setState((s) => (s ? { ...s, [key]: value } : s));
  };

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-center">
        <div>
          <p className="font-semibold text-gray-800 mb-1">Verbindung zur Datenbank fehlgeschlagen</p>
          <p className="text-sm text-gray-500 mb-4">{error}</p>
          <button onClick={() => setLocation("/datenblatt")} className="px-4 py-2 rounded-lg border">Zurück</button>
        </div>
      </div>
    );
  }
  if (!state || !activeFields) return null;

  const f = activeFields;
  const previewData: Datasheet = { ...state, ...activeFields };

  // Merkmale
  const setFeatureTitle = (gi: number, v: string) =>
    setFields((p) => ({ ...p, features: p.features.map((g, i) => (i === gi ? { ...g, title: v } : g)) }));
  const setItem = (gi: number, ii: number, v: string) =>
    setFields((p) => ({ ...p, features: p.features.map((g, i) => (i === gi ? { ...g, items: g.items.map((x, j) => (j === ii ? v : x)) } : g)) }));
  const addItem = (gi: number) =>
    setFields((p) => ({ ...p, features: p.features.map((g, i) => (i === gi ? { ...g, items: [...g.items, ""] } : g)) }));
  const removeItem = (gi: number, ii: number) =>
    setFields((p) => ({ ...p, features: p.features.map((g, i) => (i === gi ? { ...g, items: g.items.filter((_, j) => j !== ii) } : g)) }));
  const addGroup = () =>
    setFields((p) => ({ ...p, features: [...p.features, { title: "NEU", items: [""] } as FeatureGroup] }));
  const removeGroup = (gi: number) =>
    setFields((p) => ({ ...p, features: p.features.filter((_, i) => i !== gi) }));

  // Tabelle
  const td = f.tech_data;
  const setColumn = (ci: number, v: string) =>
    setFields((p) => ({ ...p, tech_data: { ...p.tech_data, columns: p.tech_data.columns.map((c, i) => (i === ci ? v : c)) } }));
  const setCell = (ri: number, ci: number, v: string) =>
    setFields((p) => ({ ...p, tech_data: { ...p.tech_data, rows: p.tech_data.rows.map((r, i) => (i === ri ? r.map((c, j) => (j === ci ? v : c)) : r)) } }));
  const addColumn = () =>
    setFields((p) => ({ ...p, tech_data: { columns: [...p.tech_data.columns, "Neu"], rows: p.tech_data.rows.map((r) => [...r, ""]) } }));
  const removeColumn = (ci: number) =>
    setFields((p) => ({ ...p, tech_data: { columns: p.tech_data.columns.filter((_, i) => i !== ci), rows: p.tech_data.rows.map((r) => r.filter((_, i) => i !== ci)) } }));
  const addRow = () =>
    setFields((p) => ({ ...p, tech_data: { ...p.tech_data, rows: [...p.tech_data.rows, p.tech_data.columns.map(() => "")] } }));
  const removeRow = (ri: number) =>
    setFields((p) => ({ ...p, tech_data: { ...p.tech_data, rows: p.tech_data.rows.filter((_, i) => i !== ri) } }));

  const save = async () => {
    if (lang !== "de") { alert("Bitte zum Speichern auf DE wechseln. EN/PL/FR werden beim Speichern automatisch übersetzt."); return; }
    if (!state.product_name.trim()) { alert("Produktname (DE) fehlt"); return; }
    setSaving(true);
    try {
      const saved = await saveDatasheet(state);
      setState(saved);
      setDirty(false);
      // Auto-Übersetzung DE → EN/PL/FR
      try {
        const map = await autoTranslate(saved.id, extractFields(saved));
        setTranslations(map);
      } catch {
        /* Übersetzung optional – Speichern war erfolgreich */
      }
    } catch (e) {
      alert("Speichern fehlgeschlagen: " + (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (next: DatasheetStatus) => {
    try {
      await setStatus(state.id, next);
      setState((s) => (s ? { ...s, status: next } : s));
    } catch (e) {
      alert("Status fehlgeschlagen: " + (e as Error).message);
    }
  };

  const print = () => { document.body.classList.add("ds-printing"); window.print(); };
  const copyPermalink = () => {
    const url = `${window.location.origin}/datenblatt/p/${state.slug}`;
    navigator.clipboard?.writeText(url);
    alert("Permanentlink kopiert:\n" + url);
  };

  const onImage = async (file?: File) => {
    if (!file) return;
    try {
      const url = await uploadImage(file);
      update("image_url", url);
    } catch (e) {
      alert("Upload fehlgeschlagen: " + (e as Error).message);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Topbar */}
      <div className="ds-no-print sticky top-0 z-40 bg-white border-b">
        <div className="container flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2 md:h-16 md:py-0">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setLocation("/datenblatt")} className="flex items-center gap-1.5 text-gray-600 hover:text-gray-900 font-medium">
              <ArrowLeft size={18} /> <span className="hidden sm:inline">Übersicht</span>
            </button>
            <div className="hidden md:block font-bold text-gray-800 truncate">Datenblatt bearbeiten</div>
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-600">{STATUS_LABEL[state.status]}</span>
            {dirty && <span className="text-xs text-amber-600">• ungespeichert</span>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={copyPermalink} className="hidden md:flex items-center gap-1.5 px-3 py-2 rounded-lg border text-gray-600 hover:bg-gray-50 text-sm" title="Permanentlink kopieren">
              <LinkIcon size={15} /> Link
            </button>
            {state.status === "entwurf" && (
              <button onClick={() => changeStatus("pruefung")} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border text-gray-700 hover:bg-gray-50 text-sm">
                <Send size={15} /> Zur Prüfung
              </button>
            )}
            {state.status === "pruefung" && (
              <>
                <button onClick={() => changeStatus("freigegeben")} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border text-gray-700 hover:bg-gray-50 text-sm">
                  <CheckCircle2 size={15} /> Freigeben
                </button>
                <button onClick={() => changeStatus("entwurf")} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border text-gray-700 hover:bg-gray-50 text-sm">
                  <RotateCcw size={15} /> Zurück zu Entwurf
                </button>
              </>
            )}
            {state.status === "freigegeben" && (
              <button onClick={() => changeStatus("archiviert")} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border text-gray-700 hover:bg-gray-50 text-sm">
                <Archive size={15} /> Archivieren
              </button>
            )}
            <button onClick={save} disabled={saving} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-white font-semibold text-sm disabled:opacity-60" style={{ background: BLUE }}>
              <Save size={15} /> {saving ? "Speichert …" : "Speichern"}
            </button>
            <button onClick={print} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border text-gray-700 hover:bg-gray-50 text-sm">
              <Download size={15} /> PDF
            </button>
            <button onClick={() => setShowPreview(true)} className="hidden md:flex items-center gap-1.5 px-3 py-2 rounded-lg border text-gray-700 hover:bg-gray-50 text-sm">
              <Eye size={15} /> Vorschau
            </button>
          </div>
        </div>
        {/* Sprache */}
        <div className="container flex items-center gap-3 py-2 border-t">
          <span className="text-xs font-bold uppercase tracking-wider text-gray-400 flex items-center gap-1"><Languages size={13} /> Sprache</span>
          <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-lg">
            {LANGS.map((l) => (
              <button
                key={l.code}
                onClick={() => setLang(l.code)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium ${lang === l.code ? "text-white" : "text-gray-600 hover:bg-white/60"}`}
                style={lang === l.code ? { background: BLUE } : {}}
              >
                <span>{l.flag}</span> {l.code.toUpperCase()}
              </button>
            ))}
          </div>
          {lang !== "de" && <span className="text-xs text-gray-400">Übersetzung – wird beim Speichern (DE) automatisch aktualisiert</span>}
        </div>
      </div>

      <div className="container py-6 grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        {/* Formular */}
        <div className="space-y-5 ds-no-print">
          {/* Header */}
          <Card title="Header" step={1}>
            <Field label="Produktname (Headline)">
              <input value={f.product_name} onChange={(e) => setFields((p) => ({ ...p, product_name: e.target.value }))} placeholder="z.B. Deckelfass 220 L RST" className={inputCls} style={ring} />
            </Field>
            <Field label="Unterzeile / Kurzbeschreibung">
              <input value={f.subtitle ?? ""} onChange={(e) => setFields((p) => ({ ...p, subtitle: e.target.value }))} placeholder="z.B. Zulassung für gefährliche Flüssigkeiten" className={inputCls} style={ring} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Prospekt-Nr."><input value={state.prospekt_nr ?? ""} onChange={(e) => update("prospekt_nr", e.target.value)} placeholder="523" className={inputCls} style={ring} /></Field>
              <Field label="Datum"><input value={state.prospekt_datum ?? ""} onChange={(e) => update("prospekt_datum", e.target.value)} placeholder="06/2026" className={inputCls} style={ring} /></Field>
            </div>
            <Field label="Produktgruppe">
              <select value={state.product_group_id ?? ""} onChange={(e) => update("product_group_id", e.target.value || null)} className={inputCls + " bg-white"} style={ring}>
                <option value="">Bitte Produktgruppe wählen …</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </Field>
          </Card>

          {/* Produktbild */}
          <Card title="Produktbild" step={2}>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 px-4 py-2 rounded-lg border text-gray-700 hover:bg-gray-50 text-sm font-medium cursor-pointer">
                <Upload size={16} /> Bild hochladen
                <input type="file" accept="image/*" className="hidden" onChange={(e) => onImage(e.target.files?.[0])} />
              </label>
              {state.image_url && (
                <>
                  <img src={state.image_url} alt="" className="h-12 w-12 object-contain border rounded" />
                  <button onClick={() => update("image_url", null)} className="text-sm text-gray-400 hover:text-red-600">Entfernen</button>
                </>
              )}
            </div>
            <Slider label={`Zoom: ${Math.round(state.image_zoom * 100)}%`} min={0.5} max={2.5} step={0.05} value={state.image_zoom} onChange={(v) => update("image_zoom", v)} />
            <div className="grid grid-cols-2 gap-4">
              <Slider label={`Verschieben X: ${state.image_offset_x}%`} min={-50} max={50} step={1} value={state.image_offset_x} onChange={(v) => update("image_offset_x", v)} />
              <Slider label={`Verschieben Y: ${state.image_offset_y}%`} min={-50} max={50} step={1} value={state.image_offset_y} onChange={(v) => update("image_offset_y", v)} />
            </div>
            <Field label="Produktbeschreibung (optional)">
              <textarea value={f.description ?? ""} onChange={(e) => setFields((p) => ({ ...p, description: e.target.value }))} rows={3} className={inputCls + " resize-y"} style={ring} />
            </Field>
          </Card>

          {/* Merkmale */}
          <Card title="Produktmerkmale" step={3}>
            <div className="space-y-4">
              {f.features.map((g, gi) => (
                <div key={gi} className="border rounded-xl p-4 bg-gray-50/50">
                  <div className="flex items-center gap-2 mb-3">
                    <input value={g.title} onChange={(e) => setFeatureTitle(gi, e.target.value)} placeholder="ÜBERSCHRIFT" className={inputCls + " font-semibold uppercase"} style={ring} />
                    <button onClick={() => removeGroup(gi)} className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg" title="Gruppe löschen"><Trash2 size={16} /></button>
                  </div>
                  <div className="space-y-2">
                    {g.items.map((it, ii) => (
                      <div key={ii} className="flex items-center gap-2">
                        <span className="text-gray-400">•</span>
                        <input value={it} onChange={(e) => setItem(gi, ii, e.target.value)} placeholder="Punkt" className={inputCls + " py-1.5"} style={ring} />
                        <button onClick={() => removeItem(gi, ii)} className="p-1.5 text-gray-300 hover:text-red-600 rounded"><X size={14} /></button>
                      </div>
                    ))}
                    <button onClick={() => addItem(gi)} className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 pl-5"><Plus size={14} /> Punkt</button>
                  </div>
                </div>
              ))}
              <button onClick={addGroup} className="flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-lg border border-dashed w-full justify-center text-gray-600 hover:bg-gray-50"><Plus size={16} /> Merkmalsgruppe hinzufügen</button>
            </div>
          </Card>

          {/* Technische Daten */}
          <Card title="Technische Daten" step={4}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    {td.columns.map((c, ci) => (
                      <th key={ci} className="p-1">
                        <div className="flex items-center gap-1">
                          <input value={c} onChange={(e) => setColumn(ci, e.target.value)} className={inputCls + " py-1.5 font-semibold"} style={ring} />
                          {td.columns.length > 1 && <button onClick={() => removeColumn(ci)} className="p-1 text-gray-300 hover:text-red-600" title="Spalte löschen"><X size={14} /></button>}
                        </div>
                      </th>
                    ))}
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {td.rows.map((row, ri) => (
                    <tr key={ri}>
                      {td.columns.map((_, ci) => (
                        <td key={ci} className="p-1">
                          <input value={row[ci] ?? ""} onChange={(e) => setCell(ri, ci, e.target.value)} className={inputCls + " py-1.5"} style={ring} />
                        </td>
                      ))}
                      <td className="p-1 text-center"><button onClick={() => removeRow(ri)} className="p-1.5 text-gray-300 hover:text-red-600"><Trash2 size={14} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex gap-2 mt-2">
              <button onClick={addRow} className="flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-lg border border-dashed flex-1 justify-center text-gray-600 hover:bg-gray-50"><Plus size={16} /> Zeile</button>
              <button onClick={addColumn} className="flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-lg border border-dashed flex-1 justify-center text-gray-600 hover:bg-gray-50"><Plus size={16} /> Spalte</button>
            </div>
          </Card>

          {/* Hinweistext */}
          <Card title="Hinweistext" step={5}>
            <textarea value={f.note_text} onChange={(e) => setFields((p) => ({ ...p, note_text: e.target.value }))} rows={4} className={inputCls + " resize-y"} style={ring} />
          </Card>

          {/* Footer */}
          <Card title="Footer" step={6}>
            <p className="text-sm text-gray-500">Firmenname, Webseite, E-Mail und Werke werden zentral gepflegt. Am einzelnen Datenblatt änderbar sind nur Prospekt-Nr. und Datum.</p>
          </Card>
        </div>

        {/* Live-Vorschau */}
        <div className="hidden lg:block ds-no-print sticky top-32">
          <div className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-2">Live-Vorschau ({lang.toUpperCase()})</div>
          <div className="bg-gray-200 rounded-xl p-4 shadow-inner">
            <ScaledDoc><DatasheetA4 data={previewData} company={company} plants={plants} lang={lang} /></ScaledDoc>
          </div>
        </div>
      </div>

      {showPreview && (
        <div className="ds-no-print fixed inset-0 z-[70] bg-black/60 flex items-center justify-center p-4 overflow-auto" onClick={() => setShowPreview(false)}>
          <div onClick={(e) => e.stopPropagation()} className="relative">
            <button onClick={() => setShowPreview(false)} className="absolute -top-3 -right-3 z-10 p-2 bg-white rounded-full shadow"><X size={18} /></button>
            <div className="shadow-2xl"><DatasheetA4 data={previewData} company={company} plants={plants} lang={lang} /></div>
          </div>
        </div>
      )}

      {createPortal(
        <div id="dsPrintRoot"><DatasheetA4 data={previewData} company={company} plants={plants} lang={lang} /></div>,
        document.body,
      )}
    </div>
  );
}

const inputCls = "w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2";
const ring = { ["--tw-ring-color" as string]: BLUE } as React.CSSProperties;

function ScaledDoc({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / A4_W));
    ro.observe(el);
    setScale(el.clientWidth / A4_W);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ width: "100%", height: A4_H * scale, overflow: "hidden" }}>
      <div style={{ width: A4_W, height: A4_H, transform: `scale(${scale})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}

function Card({ title, step, children }: { title: string; step?: number; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border p-5 shadow-sm space-y-4">
      <div className="flex items-center gap-3">
        {step != null && <span className="flex-shrink-0 w-7 h-7 rounded-full text-white text-sm font-bold flex items-center justify-center" style={{ background: BLUE }}>{step}</span>}
        <h2 className="font-bold text-base" style={{ color: "var(--fabrica-anthrazit)" }}>{title}</h2>
      </div>
      {children}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
      {children}
    </label>
  );
}

function Slider({ label, min, max, step, value, onChange }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="block text-sm text-gray-600 mb-1">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-blue-600" />
    </label>
  );
}
