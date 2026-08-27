import { describe, expect, it } from "vitest";
import { calculateFileBasedEstimate, MINIMUM_ORDER_VALUE_NET, type PricingRule } from "./priceCalculation";

const fdmRule: PricingRule = {
  processKey: "fdm",
  labelDe: "FDM-Druck",
  labelEn: "FDM Printing",
  unit: "cm3",
  pricePerUnitMin: "0.05",
  pricePerUnitMax: "0.30",
  minimumPrice: "15",
  discountFrom10: "0.15",
  discountFrom50: "0.25",
};

const millingRule: PricingRule = {
  processKey: "cnc_fraesen",
  labelDe: "CNC-Fräsen",
  labelEn: "CNC Milling",
  unit: "hour",
  pricePerUnitMin: "60",
  pricePerUnitMax: "150",
  minimumPrice: "80",
  discountFrom10: "0.15",
  discountFrom50: "0.25",
};

describe("file-based F3 price calculation", () => {
  it("enforces a 69 euro net minimum order for a small FDM part", () => {
    const result = calculateFileBasedEstimate({
      process: "FDM-Druck (Standard)", material: "PETG", quantity: 1, quality: "standard", lang: "de",
      infillPercent: 20,
      fileAnalysis: {
        fileName: "halter.stl", format: "stl", dimensionsMm: { x: 20, y: 15, z: 10 },
        volumeCm3: 1.5, triangleCount: 340, meshCount: 1, analysisSource: "mesh", warnings: [],
      },
    }, [fdmRule]);
    expect(result.costMin).toBe(MINIMUM_ORDER_VALUE_NET);
    expect(result.pricePresentation).toBe("starting_from");
    expect(result.calculationBasis).toBe("file");
    expect(result.disclaimer).toContain("69 € netto");
  });

  it("uses file geometry for a preliminary CNC milling estimate", () => {
    const result = calculateFileBasedEstimate({
      process: "CNC-Fräsen", material: "Aluminium", quantity: 1, quality: "standard", lang: "de",
      fileAnalysis: {
        fileName: "aufnahme.stp", format: "step", dimensionsMm: { x: 180, y: 90, z: 35 },
        volumeCm3: 142, triangleCount: 8400, meshCount: 1, analysisSource: "cad", warnings: [],
      },
    }, [millingRule]);
    expect(result.costMin).toBeGreaterThanOrEqual(MINIMUM_ORDER_VALUE_NET);
    expect(result.costMax).toBeGreaterThanOrEqual(result.costMin);
    expect(result.breakdown.some((item) => item.label === "Abmessungen")).toBe(true);
  });

  it("accepts manual dimensions as a fallback without a file", () => {
    const result = calculateFileBasedEstimate({
      process: "FDM-Druck (Standard)", material: "PLA", quantity: 1, quality: "standard", lang: "en",
      sizeX: 40, sizeY: 30, sizeZ: 20,
    }, [fdmRule]);
    expect(result.calculationBasis).toBe("manual");
    expect(result.confidence).toBe("low");
  });
});

