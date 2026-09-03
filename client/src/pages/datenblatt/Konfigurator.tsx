import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import PageLayout from "@/components/PageLayout";
import { usePageMeta } from "@/hooks/usePageMeta";
import { Search, Plus, ExternalLink, Pencil, Trash2, AlertTriangle } from "lucide-react";
import {
  DatasheetListRow, DatasheetStatus, STATUS_LABEL,
  listDatasheets, createDatasheet, removeDatasheet,
} from "./data";

const BLUE = "#2563eb";

const TABS: { key: DatasheetStatus | "alle"; label: string }[] = [
  { key: "alle", label: "Alle" },
  { key: "entwurf", label: "Entwurf" },
  { key: "pruefung", label: "In Prüfung" },
  { key: "freigegeben", label: "Freigegeben" },
  { key: "archiviert", label: "Archiviert" },
];

function StatusBadge({ status }: { status: DatasheetStatus }) {
  const filled = status === "freigegeben";
  return (
    <span
      className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold"
      style={filled ? { background: BLUE, color: "#fff" } : { background: "#fff", color: "#444", border: "1px solid #d6d6d6" }}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

export default function Konfigurator() {
  const [, setLocation] = useLocation();
  const [rows, setRows] = useState<DatasheetListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<DatasheetStatus | "alle">("alle");

  usePageMeta({
    titleDe: "Produktdatenblatt-Konfigurator",
    titleEn: "Product Data Sheet Configurator",
    descriptionDe: "Zentrale Pflege aller Produktdatenblätter – mit Permanentlink und PDF-Export.",
    descriptionEn: "Central management of all product data sheets – with permanent link and PDF export.",
    canonical: "/datenblatt",
  });

  const reload = () => {
    setLoading(true);
    listDatasheets()
      .then((r) => { setRows(r); setError(null); })
      .catch((e) => setError(e.message ?? "Fehler beim Laden"))
      .finally(() => setLoading(false));
  };
  useEffect(reload, []);

  const counts = useMemo(() => {
    const c: Record<string, number> = { alle: rows.length };
    (["entwurf", "pruefung", "freigegeben", "archiviert"] as DatasheetStatus[]).forEach(
      (s) => (c[s] = rows.filter((r) => r.status === s).length),
    );
    return c;
  }, [rows]);

  const filtered = rows.filter((r) => {
    const ql = q.trim().toLowerCase();
    const mq = !ql || r.product_name.toLowerCase().includes(ql) || (r.prospekt_nr ?? "").toLowerCase().includes(ql);
    const ms = tab === "alle" || r.status === tab;
    return mq && ms;
  });

  const handleNew = async () => {
    try {
      const d = await createDatasheet();
      setLocation(`/datenblatt/${d.id}`);
    } catch (e) {
      alert("Konnte nicht anlegen: " + (e as Error).message);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Dieses Datenblatt wirklich löschen?")) return;
    try {
      await removeDatasheet(id);
      reload();
    } catch (e) {
      alert("Löschen fehlgeschlagen: " + (e as Error).message);
    }
  };

  return (
    <PageLayout>
      <div className="container py-8 md:py-12">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold" style={{ color: "var(--fabrica-anthrazit)" }}>
              Produktdatenblatt-Konfigurator
            </h1>
            <p className="text-gray-500 mt-2 max-w-md">
              Zentrale Pflege aller Datenblätter – mit Permanentlink und PDF-Export.
            </p>
          </div>
          <button
            onClick={handleNew}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-white font-semibold transition-opacity hover:opacity-90 flex-shrink-0"
            style={{ background: BLUE }}
          >
            <Plus size={18} /> Neues Datenblatt
          </button>
        </div>

        {error && (
          <div className="mb-5 flex items-start gap-2 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm">
            <AlertTriangle size={18} className="flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Verbindung zur Datenbank fehlgeschlagen</p>
              <p>{error}</p>
            </div>
          </div>
        )}

        {/* Suche */}
        <div className="relative mb-5 max-w-2xl">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Suchen nach Produktname oder Prospektnummer …"
            className="w-full pl-11 pr-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2"
            style={{ ["--tw-ring-color" as string]: BLUE }}
          />
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 mb-5 bg-gray-100 p-1 rounded-xl w-fit">
          {TABS.map((tt) => (
            <button
              key={tt.key}
              onClick={() => setTab(tt.key)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 ${
                tab === tt.key ? "text-white" : "text-gray-600 hover:bg-white/60"
              }`}
              style={tab === tt.key ? { background: BLUE } : {}}
            >
              {tt.label}
              <span className={`text-xs ${tab === tt.key ? "text-white/80" : "text-gray-400"}`}>{counts[tt.key] ?? 0}</span>
            </button>
          ))}
        </div>

        {/* Tabelle */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-left text-gray-500">
                <th className="px-5 py-3 font-semibold">Produktname</th>
                <th className="px-5 py-3 font-semibold">Prospekt</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Zuletzt geändert</th>
                <th className="px-5 py-3 font-semibold text-right">Aktionen</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-gray-400">
                    {loading ? "Lädt …" : "Keine Datenblätter gefunden."}
                  </td>
                </tr>
              )}
              {filtered.map((r) => (
                <tr
                  key={r.id}
                  className="border-t border-gray-100 hover:bg-gray-50 transition-colors cursor-pointer"
                  onClick={() => setLocation(`/datenblatt/${r.id}`)}
                >
                  <td className="px-5 py-4 font-medium" style={{ color: "var(--fabrica-anthrazit)" }}>
                    {r.product_name || <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-5 py-4 text-gray-600">
                    {r.prospekt_nr ? `Nr. ${r.prospekt_nr}` : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-5 py-4"><StatusBadge status={r.status} /></td>
                  <td className="px-5 py-4 text-gray-500">{new Date(r.updated_at).toLocaleString("de-DE")}</td>
                  <td className="px-5 py-4">
                    <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => setLocation(`/datenblatt/${r.id}`)} className="p-2 rounded-lg text-gray-500 hover:bg-gray-100" title="Bearbeiten">
                        <Pencil size={16} />
                      </button>
                      <a href={`/datenblatt/p/${r.slug}`} target="_blank" rel="noreferrer" className="p-2 rounded-lg text-gray-500 hover:bg-gray-100" title="Öffentlich öffnen">
                        <ExternalLink size={16} />
                      </a>
                      <button onClick={() => handleDelete(r.id)} className="p-2 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600" title="Löschen">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </PageLayout>
  );
}
