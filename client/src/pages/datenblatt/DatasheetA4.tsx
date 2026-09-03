import siepeLogo from "@/assets/siepe-logo.jpg";
import type { Company, Datasheet, Plant } from "./data";
import { SHEET_T, type Lang } from "./i18n";

interface Props {
  data: Datasheet;
  company: Company | null;
  plants: Plant[];
  lang?: Lang;
}

// Siepe-Sheet-Farben (entsprechen den CSS-Variablen der Lovable-Vorlage)
const C = {
  headline: "hsl(207 75% 38%)",
  rule: "hsl(207 75% 38%)",
  tableHeader: "hsl(210 16% 94%)",
  tableBorder: "hsl(0 0% 80%)",
  muted: "hsl(0 0% 35%)",
  text: "hsl(0 0% 12%)",
  bg: "hsl(0 0% 100%)",
};

/**
 * Wiederverwendbare A4-Vorlage im Siepe-Stil (210 × 297 mm).
 * Identisch genutzt in Editor-Vorschau, öffentlicher Permalink-Seite und PDF/Druck.
 * Portiert aus der Lovable-App (data-sheet-design), Farben/Maße 1:1.
 */
export function DatasheetA4({ data, company, plants, lang = "de" }: Props) {
  const t = SHEET_T[lang];
  return (
    <div
      className="ds-doc"
      style={{
        width: "210mm",
        height: "297mm",
        background: C.bg,
        color: C.text,
        fontFamily: 'Arial, Helvetica, "Helvetica Neue", sans-serif',
        letterSpacing: "normal",
        fontKerning: "none",
        position: "relative",
        overflow: "hidden",
        boxSizing: "border-box",
      }}
    >
      {/* Innenpadding, Footer fix unten */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          padding: "14mm 14mm 42mm 14mm",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* HEADER */}
        <header style={{ marginBottom: "6mm" }}>
          <h1 style={{ margin: 0, color: C.headline, fontSize: "22pt", lineHeight: 1.15, fontWeight: 700, textTransform: "uppercase" }}>
            {data.product_name || t.productName}
          </h1>
          {data.subtitle && (
            <p style={{ margin: 0, color: C.headline, fontSize: "13pt", lineHeight: 1.2, marginTop: "1mm" }}>
              {data.subtitle}
            </p>
          )}
          <div style={{ borderBottom: `0.6pt solid ${C.rule}`, marginTop: "3mm" }} />
        </header>

        {/* OBEN: Bild links, Merkmale rechts */}
        <section style={{ display: "grid", gridTemplateColumns: "85mm 1fr", gap: "8mm", minHeight: "95mm" }}>
          <div style={{ width: "85mm", height: "95mm", overflow: "hidden", position: "relative" }}>
            {data.image_url ? (
              <img
                src={data.image_url}
                alt={data.product_name}
                draggable={false}
                crossOrigin="anonymous"
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  transform: `translate(${data.image_offset_x}%, ${data.image_offset_y}%) scale(${data.image_zoom})`,
                  transformOrigin: "center center",
                  userSelect: "none",
                }}
              />
            ) : (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  border: `0.4pt dashed ${C.tableBorder}`,
                  color: C.muted,
                  fontSize: "9pt",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {t.productImage}
              </div>
            )}
          </div>

          <div style={{ fontSize: "9.5pt", lineHeight: 1.35 }}>
            {data.description && <p style={{ margin: 0, marginBottom: "3mm" }}>{data.description}</p>}
            {data.features.map((group, gi) => (
              <div key={gi} style={{ marginBottom: "2.5mm" }}>
                <div style={{ fontWeight: 700, fontSize: "9.5pt", marginBottom: "0.5mm" }}>{group.title}</div>
                <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
                  {group.items
                    .filter((it) => it.trim().length > 0)
                    .map((it, ii) => (
                      <li key={ii} style={{ paddingLeft: "3mm", position: "relative" }}>
                        <span style={{ position: "absolute", left: 0, top: 0 }}>•</span>
                        {it}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* TECHNISCHE DATEN */}
        <section style={{ marginTop: "4mm", flex: 1, minHeight: 0 }}>
          <div style={{ fontWeight: 700, fontSize: "11pt", color: C.muted, letterSpacing: "0.02em", marginBottom: "2mm" }}>
            {t.technicalData}
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "9.5pt", tableLayout: "fixed" }}>
            <thead>
              <tr style={{ background: C.tableHeader }}>
                {data.tech_data.columns.map((col, ci) => (
                  <th
                    key={ci}
                    style={{ border: `0.4pt solid ${C.tableBorder}`, padding: "2mm 2.5mm", textAlign: "left", fontWeight: 700, verticalAlign: "top", wordBreak: "break-word" }}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.tech_data.rows.map((row, ri) => (
                <tr key={ri}>
                  {data.tech_data.columns.map((_, ci) => (
                    <td
                      key={ci}
                      style={{ border: `0.4pt solid ${C.tableBorder}`, padding: "2mm 2.5mm", verticalAlign: "top", fontWeight: ci === 0 ? 700 : 400, wordBreak: "break-word" }}
                    >
                      {row[ci] ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          <p style={{ fontSize: "8.5pt", color: C.muted, lineHeight: 1.35, marginTop: "4mm" }}>{data.note_text}</p>
        </section>
      </div>

      {/* FOOTER fix unten */}
      <footer style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "0 14mm 10mm 14mm", fontSize: "7.5pt", lineHeight: 1.35 }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `1fr repeat(${plants.length}, 1fr) 24mm`,
            gap: "4mm",
            alignItems: "end",
          }}
        >
          <div>
            <div style={{ fontWeight: 700 }}>{company?.name ?? ""}</div>
            <div>{company?.website ?? ""}</div>
            <div>{company?.email ?? ""}</div>
            <div style={{ marginTop: "1.5mm" }}>
              {data.prospekt_datum || ""}
              {data.prospekt_nr ? ` | ${t.prospekt} ${data.prospekt_nr}` : ""}
            </div>
          </div>
          {plants.map((p) => (
            <div key={p.id} style={{ borderLeft: `0.4pt solid ${C.tableBorder}`, paddingLeft: "3mm" }}>
              <div style={{ fontWeight: 700 }}>{p.name}</div>
              <div>{p.address_line1}</div>
              <div>
                {p.postal_code} {p.city}
              </div>
              <div>{p.phone}</div>
            </div>
          ))}
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "flex-end" }}>
            <img src={siepeLogo} alt="SIEPE Logo" style={{ width: "22mm", height: "auto", objectFit: "contain" }} crossOrigin="anonymous" />
          </div>
        </div>
      </footer>
    </div>
  );
}

export default DatasheetA4;
