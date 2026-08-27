import { describe, expect, it } from "vitest";
import { calculatorInputSchema, type CalculatorInput } from "./routers/calculator";

describe("calculatorInputSchema validation", () => {
  it("should accept a valid minimal input", () => {
    const input: CalculatorInput = {
      process: "FDM-Druck (Standard)",
      material: "PETG",
      quantity: 5,
      quality: "standard",
      lang: "de",
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it("should accept input with dimensions", () => {
    const input = {
      process: "FDM-Druck (Standard)",
      material: "PETG",
      quantity: 1,
      quality: "standard",
      lang: "de",
      sizeX: 80,
      sizeY: 60,
      sizeZ: 40,
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it("should accept input with volume", () => {
    const input = {
      process: "SLS-Druck (Selektives Lasersintern)",
      material: "PA12 (Nylon)",
      quantity: 10,
      quality: "fine",
      lang: "en",
      volumeCm3: 25.5,
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it("should accept FDM input with infill", () => {
    const input = {
      process: "FDM-Druck (Standard)",
      material: "PLA",
      quantity: 3,
      quality: "draft",
      lang: "de",
      infillPercent: 20,
      postProcessing: ["Sandstrahlen", "Lackieren"],
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it("should reject empty process", () => {
    const input = {
      process: "",
      material: "PETG",
      quantity: 1,
      quality: "standard",
      lang: "de",
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it("should reject empty material", () => {
    const input = {
      process: "FDM-Druck (Standard)",
      material: "",
      quantity: 1,
      quality: "standard",
      lang: "de",
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it("should reject quantity of 0", () => {
    const input = {
      process: "FDM-Druck (Standard)",
      material: "PETG",
      quantity: 0,
      quality: "standard",
      lang: "de",
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it("should reject quantity above 10000", () => {
    const input = {
      process: "FDM-Druck (Standard)",
      material: "PETG",
      quantity: 10001,
      quality: "standard",
      lang: "de",
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it("should reject invalid quality value", () => {
    const input = {
      process: "FDM-Druck (Standard)",
      material: "PETG",
      quantity: 1,
      quality: "super-ultra",
      lang: "de",
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it("should reject invalid language", () => {
    const input = {
      process: "FDM-Druck (Standard)",
      material: "PETG",
      quantity: 1,
      quality: "standard",
      lang: "fr",
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it("should reject infill below 5", () => {
    const input = {
      process: "FDM-Druck (Standard)",
      material: "PLA",
      quantity: 1,
      quality: "standard",
      lang: "de",
      infillPercent: 4,
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it("should reject infill above 100", () => {
    const input = {
      process: "FDM-Druck (Standard)",
      material: "PLA",
      quantity: 1,
      quality: "standard",
      lang: "de",
      infillPercent: 101,
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it("should reject description longer than 1000 chars", () => {
    const input = {
      process: "FDM-Druck (Standard)",
      material: "PLA",
      quantity: 1,
      quality: "standard",
      lang: "de",
      description: "a".repeat(1001),
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it("should default quality to standard if not provided", () => {
    const input = {
      process: "FDM-Druck (Standard)",
      material: "PETG",
      quantity: 1,
      lang: "de",
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.quality).toBe("standard");
    }
  });

  it("should default lang to de if not provided", () => {
    const input = {
      process: "FDM-Druck (Standard)",
      material: "PETG",
      quantity: 1,
    };
    const result = calculatorInputSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.lang).toBe("de");
    }
  });

  it("should accept file analysis derived from an uploaded CAD file", () => {
    const result = calculatorInputSchema.safeParse({
      process: "CNC-Fräsen",
      material: "Aluminium",
      quantity: 1,
      fileAnalysis: {
        fileName: "halterung.stp",
        format: "step",
        dimensionsMm: { x: 84.2, y: 55, z: 18 },
        volumeCm3: 21.4,
        triangleCount: 520,
        meshCount: 1,
        analysisSource: "cad",
        warnings: [],
      },
    });
    expect(result.success).toBe(true);
  });
});
