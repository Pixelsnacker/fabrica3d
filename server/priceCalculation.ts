import type { ModelAnalysis } from "./modelAnalysis";

export const MINIMUM_ORDER_VALUE_NET = 69;

export type PricingRule = {
  processKey: string;
  labelDe: string;
  labelEn: string;
  unit: "cm3" | "hour" | "object";
  pricePerUnitMin: string | number;
  pricePerUnitMax: string | number;
  minimumPrice: string | number;
  discountFrom10: string | number;
  discountFrom50: string | number;
  noteDe?: string | null;
  noteEn?: string | null;
};

export type PriceCalculationInput = {
  process: string;
  material: string;
  quantity: number;
  quality: "draft" | "standard" | "fine" | "ultra";
  infillPercent?: number;
  postProcessing?: string[];
  description?: string;
  lang: "de" | "en";
  fileAnalysis?: ModelAnalysis;
  sizeX?: number;
  sizeY?: number;
  sizeZ?: number;
  volumeCm3?: number;
};

export type FileCalculatorResult = {
  costMin: number;
  costMax: number;
  currency: "EUR";
  deliveryDays: number;
  deliveryDaysMax: number;
  confidence: "low" | "medium" | "high";
  summary: string;
  breakdown: Array<{ label: string; value: string }>;
  recommendations: string[];
  warnings: string[];
  disclaimer: string;
  calculationBasis: "file" | "manual";
  pricePresentation: "starting_from";
  fileAnalysis?: ModelAnalysis;
};

function asNumber(value: string | number): number {
  const parsed = typeof value === "number" ? value : Number.parseFloat(value);
  if (!Number.isFinite(parsed)) throw new Error("Ungültige Preisregel in der Preiskonfiguration.");
  return parsed;
}

function roundEuro(value: number): number {
  return Math.ceil(value);
}

function resolveProcessKey(process: string): string | null {
  const normalized = process.toLowerCase();
  if (normalized.includes("endlosfaser") || normalized.includes("continuous fiber")) return "fdm_fiber";
  if (normalized.includes("fdm")) return "fdm";
  if (normalized.includes("sla")) return "sla";
  if (normalized.includes("dlp")) return "dlp";
  if (normalized.includes("sls")) return "sls";
  if (normalized.includes("mjf")) return "mjf";
  if (normalized.includes("polyjet")) return "polyjet";
  if (normalized.includes("sand")) return "sanddruck";
  if (normalized.includes("fräsen") || normalized.includes("milling")) return "cnc_fraesen";
  if (normalized.includes("drehen") || normalized.includes("turning")) return "cnc_drehen";
  if (normalized.includes("wasser") || normalized.includes("water")) return "wasserstrahl";
  if (normalized.includes("laser")) return "laser";
  if (normalized.includes("cad")) return "cad";
  if (normalized.includes("scan")) return "scan_3d";
  return null;
}

function getGeometry(input: PriceCalculationInput) {
  if (input.fileAnalysis) {
    return {
      volumeCm3: input.fileAnalysis.volumeCm3,
      dimensionsMm: input.fileAnalysis.dimensionsMm,
      source: "file" as const,
    };
  }
  if (input.volumeCm3) {
    const side = Math.cbrt(input.volumeCm3 * 1000);
    return {
      volumeCm3: input.volumeCm3,
      dimensionsMm: { x: side, y: side, z: side },
      source: "manual" as const,
    };
  }
  if (input.sizeX && input.sizeY && input.sizeZ) {
    return {
      volumeCm3: (input.sizeX * input.sizeY * input.sizeZ) / 1000,
      dimensionsMm: { x: input.sizeX, y: input.sizeY, z: input.sizeZ },
      source: "manual" as const,
    };
  }
  throw new Error("Bitte laden Sie eine CAD-Datei hoch oder geben Sie Volumen beziehungsweise Abmessungen an.");
}

function qualityMultiplier(quality: PriceCalculationInput["quality"]): number {
  return { draft: 0.8, standard: 1, fine: 1.25, ultra: 1.5 }[quality];
}

function discountMultiplier(quantity: number, pricing: PricingRule): number {
  if (quantity >= 50) return 1 - asNumber(pricing.discountFrom50);
  if (quantity >= 10) return 1 - asNumber(pricing.discountFrom10);
  return 1;
}

function fdmMaterialFactor(infillPercent: number | undefined): number {
  const infill = Math.min(Math.max(infillPercent ?? 20, 5), 100) / 100;
  return Math.min(1, 0.18 + 0.82 * infill);
}

function estimateCncHours(dimensionsMm: { x: number; y: number; z: number }, complexity: number): number {
  const stockVolumeCm3 = (dimensionsMm.x * dimensionsMm.y * dimensionsMm.z) / 1000;
  const longestSide = Math.max(dimensionsMm.x, dimensionsMm.y, dimensionsMm.z);
  return Math.min(24, 0.45 + stockVolumeCm3 / 2500 + longestSide / 1500 + Math.min(complexity / 20000, 1.5));
}

function localizedText(lang: "de" | "en", de: string, en: string): string {
  return lang === "de" ? de : en;
}

export function calculateFileBasedEstimate(input: PriceCalculationInput, rules: PricingRule[]): FileCalculatorResult {
  const processKey = resolveProcessKey(input.process);
  const pricing = rules.find((rule) => rule.processKey === processKey);
  if (!pricing) throw new Error("Für das gewählte Verfahren ist keine Preisregel hinterlegt.");

  const geometry = getGeometry(input);
  const isFdm = processKey === "fdm" || processKey === "fdm_fiber";
  const postProcessingMultiplier = 1 + Math.min((input.postProcessing?.length ?? 0) * 0.1, 0.35);
  const multiplier = qualityMultiplier(input.quality) * postProcessingMultiplier;
  const quantityMultiplier = discountMultiplier(input.quantity, pricing);
  let basisDescription = "";
  let estimateMin = 0;
  let estimateMax = 0;

  if (pricing.unit === "cm3") {
    const chargeableVolume = geometry.volumeCm3 * (isFdm ? fdmMaterialFactor(input.infillPercent) : 1);
    estimateMin = chargeableVolume * asNumber(pricing.pricePerUnitMin) * input.quantity * multiplier * quantityMultiplier;
    estimateMax = chargeableVolume * asNumber(pricing.pricePerUnitMax) * input.quantity * multiplier * quantityMultiplier;
    basisDescription = localizedText(
      input.lang,
      `${chargeableVolume.toFixed(1)} cm³ kalkulatorisches Fertigungsvolumen`,
      `${chargeableVolume.toFixed(1)} cm³ calculated production volume`,
    );
  } else if (pricing.unit === "hour") {
    const hours = estimateCncHours(geometry.dimensionsMm, input.fileAnalysis?.triangleCount ?? 0);
    estimateMin = hours * asNumber(pricing.pricePerUnitMin) * multiplier;
    estimateMax = hours * asNumber(pricing.pricePerUnitMax) * multiplier;
    basisDescription = localizedText(
      input.lang,
      `${hours.toFixed(1)} h vorläufige Maschinenzeit aus Bauraum und Geometrie`,
      `${hours.toFixed(1)} h preliminary machine time based on envelope and geometry`,
    );
  } else {
    estimateMin = asNumber(pricing.pricePerUnitMin) * input.quantity * multiplier;
    estimateMax = asNumber(pricing.pricePerUnitMax) * input.quantity * multiplier;
    basisDescription = localizedText(input.lang, "objektbasierte Kalkulation", "object-based calculation");
  }

  const materialMinimum = asNumber(pricing.minimumPrice) * input.quantity * quantityMultiplier;
  const costMin = Math.max(MINIMUM_ORDER_VALUE_NET, roundEuro(Math.max(estimateMin, materialMinimum)));
  const costMax = Math.max(costMin, roundEuro(Math.max(estimateMax, materialMinimum)));
  const fileName = input.fileAnalysis?.fileName;
  const inputSource = geometry.source === "file"
    ? localizedText(input.lang, `aus der Datei „${fileName}“`, `from the file “${fileName}”`)
    : localizedText(input.lang, "aus Ihren manuellen Angaben", "from your manual inputs");

  const warnings = [
    ...(input.fileAnalysis?.warnings ?? []),
    localizedText(
      input.lang,
      "Der Richtwert berücksichtigt noch keine Toleranzen, Spannmittel, Nachbearbeitung im Detail, Lieferadresse oder Versand.",
      "This reference value does not yet include tolerances, workholding, detailed finishing, delivery address or shipping.",
    ),
  ];

  return {
    costMin,
    costMax,
    currency: "EUR",
    deliveryDays: 5,
    deliveryDaysMax: 10,
    confidence: input.fileAnalysis ? "medium" : "low",
    summary: localizedText(
      input.lang,
      `Der unverbindliche Fertigungsrahmen wurde ${inputSource} abgeleitet. Die geometrische Auswertung dient der ersten Budgetorientierung; der genaue Preis folgt nach technischer Prüfung.`,
      `The non-binding manufacturing range was derived ${inputSource}. The geometry evaluation serves as an initial budget guide; the precise price follows a technical review.`,
    ),
    breakdown: [
      { label: localizedText(input.lang, "Kalkulationsbasis", "Calculation basis"), value: basisDescription },
      { label: localizedText(input.lang, "Abmessungen", "Dimensions"), value: `${geometry.dimensionsMm.x.toFixed(1)} × ${geometry.dimensionsMm.y.toFixed(1)} × ${geometry.dimensionsMm.z.toFixed(1)} mm` },
      { label: localizedText(input.lang, "Menge", "Quantity"), value: `${input.quantity} ${localizedText(input.lang, "Stück", "pcs")}` },
      { label: localizedText(input.lang, "Mindestbestellung", "Minimum order"), value: `${MINIMUM_ORDER_VALUE_NET.toLocaleString("de-DE")} € ${localizedText(input.lang, "netto zzgl. Versand", "net excl. shipping")}` },
    ],
    recommendations: [
      localizedText(input.lang, "CAD-Datei und technische Anforderungen für das verbindliche Angebot übermitteln.", "Submit the CAD file and technical requirements for a binding quote."),
      ...(input.quantity >= 10 ? [localizedText(input.lang, "Die Mengenstaffel ist im Richtwert berücksichtigt.", "The volume tier is included in this reference value.")] : []),
    ],
    warnings,
    disclaimer: localizedText(
      input.lang,
      "Unverbindlicher Fertigungsrahmen ab 69 € netto, zuzüglich Versand. Ein verbindliches Angebot erhalten Sie nach Prüfung von Geometrie, Fertigbarkeit, Material, Toleranzen und Nachbearbeitung.",
      "Non-binding manufacturing reference from €69 net, plus shipping. You will receive a binding quote after review of geometry, manufacturability, material, tolerances and finishing.",
    ),
    calculationBasis: geometry.source,
    pricePresentation: "starting_from",
    fileAnalysis: input.fileAnalysis,
  };
}
