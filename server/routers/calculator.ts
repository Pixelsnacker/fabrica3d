import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { pricingConfig } from "../../drizzle/schema";
import { analyseModelFile, type ModelAnalysis } from "../modelAnalysis";
import { calculateFileBasedEstimate, type FileCalculatorResult } from "../priceCalculation";

export const calculatorInputSchema = z.object({
  process: z.string().min(1, "Verfahren ist erforderlich"),
  material: z.string().min(1, "Material ist erforderlich"),
  quantity: z.number().int().min(1).max(10000),
  // Dimensions in mm
  sizeX: z.number().min(1).max(2000).optional(),
  sizeY: z.number().min(1).max(2000).optional(),
  sizeZ: z.number().min(1).max(2000).optional(),
  // Volume in cm³ (alternative to dimensions)
  volumeCm3: z.number().min(0.1).max(100000).optional(),
  // Quality / resolution
  quality: z.enum(["draft", "standard", "fine", "ultra"]).default("standard"),
  // Infill for FDM
  infillPercent: z.number().min(5).max(100).optional(),
  // Post-processing
  postProcessing: z.array(z.string()).optional(),
  // Free description
  description: z.string().max(1000).optional(),
  // Language
  lang: z.enum(["de", "en"]).default("de"),
  // Geometry derived from an uploaded CAD file by analyseFile
  fileAnalysis: z.object({
    fileName: z.string().min(1).max(255),
    format: z.enum(["stl", "obj", "step"]),
    dimensionsMm: z.object({ x: z.number().positive(), y: z.number().positive(), z: z.number().positive() }),
    volumeCm3: z.number().positive(),
    triangleCount: z.number().int().positive(),
    meshCount: z.number().int().positive(),
    analysisSource: z.enum(["mesh", "cad"]),
    warnings: z.array(z.string()),
  }).optional(),
});

export type CalculatorInput = z.infer<typeof calculatorInputSchema>;

export type CalculatorResult = FileCalculatorResult;

const fileAnalysisInputSchema = z.object({
  fileName: z.string().min(1).max(255),
  contentBase64: z.string().min(4).max(28_000_000),
});

export const calculatorRouter = router({
  analyseFile: publicProcedure
    .input(fileAnalysisInputSchema)
    .mutation(async ({ input }): Promise<ModelAnalysis> => {
      const content = Buffer.from(input.contentBase64, "base64");
      if (content.byteLength === 0) throw new Error("Die hochgeladene Datei ist leer.");
      return analyseModelFile(input.fileName, content);
    }),
  estimate: publicProcedure
    .input(calculatorInputSchema)
    .mutation(async ({ input }): Promise<CalculatorResult> => {
      const db = await getDb();
      if (!db) throw new Error("Die Preisberechnung ist derzeit nicht verfügbar.");
      const rules = await db.select().from(pricingConfig);
      return calculateFileBasedEstimate(input, rules);
    }),
});
