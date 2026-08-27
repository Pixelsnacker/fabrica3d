import type { Buffer } from "node:buffer";

export type SupportedModelFormat = "stl" | "obj" | "step";

export interface ModelAnalysis {
  fileName: string;
  format: SupportedModelFormat;
  dimensionsMm: { x: number; y: number; z: number };
  volumeCm3: number;
  triangleCount: number;
  meshCount: number;
  analysisSource: "mesh" | "cad";
  warnings: string[];
}

type Vector = { x: number; y: number; z: number };
type Triangle = [number, number, number];

const MAX_MODEL_FILE_BYTES = 20 * 1024 * 1024;

export function getModelFormat(fileName: string): SupportedModelFormat | null {
  const extension = fileName.trim().toLowerCase().split(".").pop();
  if (extension === "stl" || extension === "obj") return extension;
  if (extension === "stp" || extension === "step") return "step";
  return null;
}

function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function calculateMetrics(vertices: Vector[], triangles: Triangle[]) {
  if (vertices.length === 0 || triangles.length === 0) {
    throw new Error("Die Datei enthält keine auswertbare Dreiecksgeometrie.");
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const point of vertices) {
    if (![point.x, point.y, point.z].every(Number.isFinite)) {
      throw new Error("Die Datei enthält ungültige Geometriedaten.");
    }
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    minZ = Math.min(minZ, point.z);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
    maxZ = Math.max(maxZ, point.z);
  }

  let signedVolumeMm3 = 0;
  for (const [aIndex, bIndex, cIndex] of triangles) {
    const a = vertices[aIndex];
    const b = vertices[bIndex];
    const c = vertices[cIndex];
    if (!a || !b || !c) continue;

    signedVolumeMm3 += (
      a.x * (b.y * c.z - b.z * c.y)
      - a.y * (b.x * c.z - b.z * c.x)
      + a.z * (b.x * c.y - b.y * c.x)
    ) / 6;
  }

  const dimensionsMm = {
    x: round(maxX - minX, 2),
    y: round(maxY - minY, 2),
    z: round(maxZ - minZ, 2),
  };
  const volumeCm3 = round(Math.abs(signedVolumeMm3) / 1000, 3);

  if (dimensionsMm.x <= 0 || dimensionsMm.y <= 0 || dimensionsMm.z <= 0) {
    throw new Error("Die Datei hat keine gültigen dreidimensionalen Abmessungen.");
  }
  if (volumeCm3 <= 0) {
    throw new Error("Das Volumen konnte nicht bestimmt werden. Bitte prüfen Sie die CAD-Datei.");
  }

  return { dimensionsMm, volumeCm3, triangleCount: triangles.length };
}

function parseBinaryStl(content: Uint8Array): { vertices: Vector[]; triangles: Triangle[] } {
  if (content.byteLength < 84) throw new Error("Die STL-Datei ist unvollständig.");

  const view = new DataView(content.buffer, content.byteOffset, content.byteLength);
  const triangleCount = view.getUint32(80, true);
  const expectedLength = 84 + triangleCount * 50;
  if (expectedLength !== content.byteLength) {
    throw new Error("Die binäre STL-Datei ist beschädigt oder unvollständig.");
  }

  const vertices: Vector[] = [];
  const triangles: Triangle[] = [];
  for (let triangleIndex = 0; triangleIndex < triangleCount; triangleIndex += 1) {
    const offset = 84 + triangleIndex * 50;
    const vertexStart = offset + 12;
    const firstIndex = vertices.length;
    for (let vertexIndex = 0; vertexIndex < 3; vertexIndex += 1) {
      const position = vertexStart + vertexIndex * 12;
      vertices.push({
        x: view.getFloat32(position, true),
        y: view.getFloat32(position + 4, true),
        z: view.getFloat32(position + 8, true),
      });
    }
    triangles.push([firstIndex, firstIndex + 1, firstIndex + 2]);
  }
  return { vertices, triangles };
}

function parseAsciiStl(content: Uint8Array): { vertices: Vector[]; triangles: Triangle[] } {
  const text = new TextDecoder("utf-8", { fatal: false }).decode(content);
  const matches = Array.from(text.matchAll(/\bvertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)/gi));
  if (matches.length === 0 || matches.length % 3 !== 0) {
    throw new Error("Die ASCII-STL-Datei enthält keine vollständige Geometrie.");
  }

  const vertices = matches.map((match) => ({
    x: Number.parseFloat(match[1] ?? ""),
    y: Number.parseFloat(match[2] ?? ""),
    z: Number.parseFloat(match[3] ?? ""),
  }));
  const triangles: Triangle[] = [];
  for (let index = 0; index < vertices.length; index += 3) {
    triangles.push([index, index + 1, index + 2]);
  }
  return { vertices, triangles };
}

function parseStl(content: Uint8Array): { vertices: Vector[]; triangles: Triangle[] } {
  const isBinary = content.byteLength >= 84
    && new DataView(content.buffer, content.byteOffset, content.byteLength).getUint32(80, true) * 50 + 84 === content.byteLength;
  return isBinary ? parseBinaryStl(content) : parseAsciiStl(content);
}

function parseObj(content: Uint8Array): { vertices: Vector[]; triangles: Triangle[] } {
  const text = new TextDecoder("utf-8", { fatal: false }).decode(content);
  const vertices: Vector[] = [];
  const triangles: Triangle[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === "v" && parts.length >= 4) {
      vertices.push({ x: Number(parts[1]), y: Number(parts[2]), z: Number(parts[3]) });
      continue;
    }
    if (parts[0] !== "f" || parts.length < 4) continue;

    const face = parts.slice(1).map((entry) => {
      const rawIndex = Number.parseInt(entry.split("/")[0] ?? "", 10);
      return rawIndex > 0 ? rawIndex - 1 : vertices.length + rawIndex;
    });
    for (let pointIndex = 1; pointIndex < face.length - 1; pointIndex += 1) {
      triangles.push([face[0]!, face[pointIndex]!, face[pointIndex + 1]!]);
    }
  }
  return { vertices, triangles };
}

type StepImporter = {
  ReadStepFile: (content: Uint8Array, params: Record<string, unknown> | null) => {
    success: boolean;
    meshes?: Array<Record<string, unknown>>;
  };
};

let stepImporterPromise: Promise<StepImporter> | null = null;

async function getStepImporter(): Promise<StepImporter> {
  if (!stepImporterPromise) {
    stepImporterPromise = import("occt-import-js").then(async (module) => {
      const initialize = module.default;
      return initialize() as Promise<StepImporter>;
    });
  }
  return stepImporterPromise;
}

async function parseStep(content: Uint8Array) {
  const importer = await getStepImporter();
  const imported = importer.ReadStepFile(content, {
    linearUnit: "millimeter",
    linearDeflectionType: "absolute_value",
    linearDeflection: 0.15,
    angularDeflection: 0.5,
  });
  if (!imported.success || !imported.meshes?.length) {
    throw new Error("Die STEP-Datei konnte nicht geometrisch ausgewertet werden.");
  }

  const allVertices: Vector[] = [];
  const allTriangles: Triangle[] = [];
  let meshCount = 0;

  for (const mesh of imported.meshes) {
    const attributes = mesh.attributes as { position?: { array?: number[] } } | undefined;
    const directPosition = mesh.position as { array?: number[] } | undefined;
    const indices = (mesh.index as { array?: number[] } | undefined)?.array;
    const positions = attributes?.position?.array ?? directPosition?.array;
    if (!positions || positions.length < 9) continue;

    const vertexOffset = allVertices.length;
    for (let index = 0; index < positions.length; index += 3) {
      allVertices.push({ x: positions[index]!, y: positions[index + 1]!, z: positions[index + 2]! });
    }
    if (indices?.length) {
      for (let index = 0; index < indices.length; index += 3) {
        allTriangles.push([vertexOffset + indices[index]!, vertexOffset + indices[index + 1]!, vertexOffset + indices[index + 2]!]);
      }
    } else {
      for (let index = 0; index < positions.length / 3; index += 3) {
        allTriangles.push([vertexOffset + index, vertexOffset + index + 1, vertexOffset + index + 2]);
      }
    }
    meshCount += 1;
  }

  return { ...calculateMetrics(allVertices, allTriangles), meshCount };
}

export async function analyseModelFile(fileName: string, content: Uint8Array | Buffer): Promise<ModelAnalysis> {
  if (content.byteLength === 0) throw new Error("Die Datei ist leer.");
  if (content.byteLength > MAX_MODEL_FILE_BYTES) {
    throw new Error("Die CAD-Datei ist zu groß. Bitte laden Sie maximal 20 MB hoch.");
  }

  const format = getModelFormat(fileName);
  if (!format) throw new Error("Unterstützt werden STL, OBJ und STEP/STP-Dateien.");

  const fileContent = new Uint8Array(content);
  if (format === "step") {
    const result = await parseStep(fileContent);
    return {
      fileName,
      format,
      dimensionsMm: result.dimensionsMm,
      volumeCm3: result.volumeCm3,
      triangleCount: result.triangleCount,
      meshCount: result.meshCount,
      analysisSource: "cad",
      warnings: result.meshCount > 1 ? ["Die STEP-Datei enthält mehrere Körper; das Gesamtvolumen wurde berücksichtigt."] : [],
    };
  }

  const geometry = format === "stl" ? parseStl(fileContent) : parseObj(fileContent);
  const result = calculateMetrics(geometry.vertices, geometry.triangles);
  return {
    fileName,
    format,
    dimensionsMm: result.dimensionsMm,
    volumeCm3: result.volumeCm3,
    triangleCount: result.triangleCount,
    meshCount: 1,
    analysisSource: "mesh",
    warnings: [],
  };
}
