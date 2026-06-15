import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRoute } from "wouter";
import { Download } from "lucide-react";
import {
  Datasheet, Company, Plant, TranslatableFields,
  getDatasheetBySlug, getTranslations, loadStammdaten, mergeForLang,
} from "./data";
import { LANGS, SHEET_T, isLang, type Lang } from "./i18n";
import { DatasheetA4 } from "./DatasheetA4";

/**
 * Öffentliche, dauerhafte Ansicht unter /datenblatt/p/:slug.
 * Permanentlink für Webseite & ERP (Lotus Notes) – zeigt immer den aktuellen
 * Stand aus der gemeinsamen Supabase. ?embed=1 ohne Toolbar, ?pdf=1 Druckdialog,
 * ?lang=en|pl|fr Startsprache.
 */
export default function PublicView() {
  const [, params] = useRoute("/datenblatt/p/:slug");
  const slug = params?.slug ?? "";
  const search = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
  const embed = search.get("embed") === "1";
  const startLang = search.get("lang");

  const [data, setData] = useState<Datasheet | null | undefined>(undefined);
  const [translations, setTranslations] = useState<Partial<Record<Lang, TranslatableFields>>>({});
  const [company, setCompany] = useState<Company | null>(null);
  const [plants, setPlants] = useState<Plant[]>([]);
  const [lang, setLang] = useState<Lang>(isLang(startLang) ? startLang : "de");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const d = await getDatasheetBySlug(slug);
        if (!active) return;
        if (!d) { setData(null); return; }
        const [tr, st] = await Promise.all([getTranslations(d.id), loadStammdaten()]);
        if (!active) return;
        setData(d);
        setTranslations(tr);
        setCompany(st.company);
        setPlants(st.plants);
      } catch {
        if (active) setData(null);
      }
    })();
    return () => { active = false; };
  }, [slug]);

  const print = () => { document.body.classList.add("ds-printing"); window.print(); };
  useEffect(() => {
    const after = () => document.body.classList.remove("ds-printing");
    window.addEventListener("afterprint", after);
    return () => window.removeEventListener("afterprint", after);
  }, []);
  useEffect(() => {
    if (data && search.get("pdf") === "1") {
      const t = setTimeout(print, 500);
      return () => clearTimeout(t);
    }
  }, [data]);

  if (data === undefined) return <div className="min-h-screen flex items-center justify-center text-gray-400">{SHEET_T[lang].loading}</div>;
  if (data === null) return <div className="min-h-screen flex items-center justify-center text-gray-500">{SHEET_T[lang].notFoundTitle}</div>;

  const rendered = mergeForLang(data, translations, lang);

  return (
    <div className="min-h-screen bg-gray-200 flex flex-col items-center py-6 px-2">
      {!embed && (
        <div className="ds-no-print w-full max-w-[210mm] flex items-center justify-between mb-4 px-1">
          <div className="flex items-center gap-1 bg-white p-1 rounded-lg shadow-sm">
            {LANGS.map((l) => (
              <button
                key={l.code}
                onClick={() => setLang(l.code)}
                className={`px-3 py-1.5 rounded-md text-sm font-medium ${lang === l.code ? "text-white" : "text-gray-600 hover:bg-gray-100"}`}
                style={lang === l.code ? { background: "#2563eb" } : {}}
              >
                {l.flag} {l.code.toUpperCase()}
              </button>
            ))}
          </div>
          <button onClick={print} className="flex items-center gap-2 px-4 py-2 rounded-lg text-white font-semibold shadow-sm" style={{ background: "#2563eb" }}>
            <Download size={16} /> {SHEET_T[lang].downloadPdf}
          </button>
        </div>
      )}

      <div className="ds-no-print shadow-2xl bg-white">
        <DatasheetA4 data={rendered} company={company} plants={plants} lang={lang} />
      </div>

      {createPortal(
        <div id="dsPrintRoot"><DatasheetA4 data={rendered} company={company} plants={plants} lang={lang} /></div>,
        document.body,
      )}
    </div>
  );
}
