import { describe, expect, it } from "vitest";
import {
  LOCAL_EMBED_DIM,
  cosineSimilarity,
  hybridScore,
  lexicalOverlap,
  localEmbedding,
} from "./_core/embeddings";

describe("localEmbedding", () => {
  it("liefert einen normalisierten Vektor fester Länge", () => {
    const v = localEmbedding("Mark Two Onyx Glasfaser Halterung");
    expect(v).toHaveLength(LOCAL_EMBED_DIM);
    const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
    expect(norm).toBeCloseTo(1, 5);
  });

  it("ist deterministisch", () => {
    const a = localEmbedding("Warping bei großen Teilen");
    const b = localEmbedding("Warping bei großen Teilen");
    expect(a).toEqual(b);
  });
});

describe("cosineSimilarity", () => {
  it("ist 1 für identische Vektoren", () => {
    const v = localEmbedding("PA12 Lieferant Preis");
    expect(cosineSimilarity(v, v)).toBeCloseTo(1, 6);
  });

  it("gibt 0 bei unterschiedlicher Länge zurück", () => {
    expect(cosineSimilarity([1, 2, 3], [1, 2])).toBe(0);
  });
});

describe("semantische Ähnlichkeit (lokaler Fallback)", () => {
  it("bewertet thematisch ähnliche Texte höher als unverwandte", () => {
    const query = "Warping bei großen Onyx-Teilen vermeiden";
    const related = localEmbedding(
      "Onyx Teil hat sich verzogen, Warping am Rand, Heizbett höher"
    );
    const unrelated = localEmbedding(
      "Lieferant für Edelstahlschrauben in München, Preis pro Stück"
    );
    const simRelated = cosineSimilarity(localEmbedding(query), related);
    const simUnrelated = cosineSimilarity(localEmbedding(query), unrelated);
    expect(simRelated).toBeGreaterThan(simUnrelated);
  });
});

describe("lexicalOverlap", () => {
  it("erkennt Überschneidungen", () => {
    expect(lexicalOverlap("onyx warping rand", "warping am rand")).toBeGreaterThan(0);
    expect(lexicalOverlap("onyx", "edelstahl schraube")).toBe(0);
  });
});

describe("hybridScore", () => {
  it("trägt auch ohne kompatiblen Vektor über die Lexik", () => {
    const score = hybridScore({
      queryVector: localEmbedding("pa12 lieferant"),
      itemVector: null,
      queryText: "pa12 lieferant",
      itemText: "günstiger pa12 lieferant gefunden",
    });
    expect(score).toBeGreaterThan(0);
  });
});
