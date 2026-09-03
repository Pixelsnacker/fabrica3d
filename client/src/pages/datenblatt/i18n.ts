// UI-Übersetzungen für die A4-Vorlage und die öffentliche Seite
export type Lang = "de" | "en" | "pl" | "fr";

export const LANGS: { code: Lang; label: string; flag: string }[] = [
  { code: "de", label: "Deutsch", flag: "🇩🇪" },
  { code: "en", label: "English", flag: "🇬🇧" },
  { code: "pl", label: "Polski", flag: "🇵🇱" },
  { code: "fr", label: "Français", flag: "🇫🇷" },
];

export const SHEET_T: Record<Lang, {
  technicalData: string;
  prospekt: string;
  productImage: string;
  productName: string;
  downloadPdf: string;
  notFoundTitle: string;
  loading: string;
}> = {
  de: { technicalData: "TECHNISCHE DATEN", prospekt: "Prospekt Nr.", productImage: "Produktbild", productName: "Produktname", downloadPdf: "PDF herunterladen", notFoundTitle: "Datenblatt nicht gefunden", loading: "Lädt …" },
  en: { technicalData: "TECHNICAL DATA", prospekt: "Brochure No.", productImage: "Product image", productName: "Product name", downloadPdf: "Download PDF", notFoundTitle: "Datasheet not found", loading: "Loading …" },
  pl: { technicalData: "DANE TECHNICZNE", prospekt: "Nr katalogu", productImage: "Zdjęcie produktu", productName: "Nazwa produktu", downloadPdf: "Pobierz PDF", notFoundTitle: "Karta produktu nie znaleziona", loading: "Ładowanie …" },
  fr: { technicalData: "DONNÉES TECHNIQUES", prospekt: "Brochure n°", productImage: "Image du produit", productName: "Nom du produit", downloadPdf: "Télécharger le PDF", notFoundTitle: "Fiche produit introuvable", loading: "Chargement …" },
};

export function isLang(x: string | undefined | null): x is Lang {
  return x === "de" || x === "en" || x === "pl" || x === "fr";
}
