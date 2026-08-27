import { describe, expect, it } from "vitest";
import { analyseModelFile, getModelFormat } from "./modelAnalysis";

const tetrahedronStl = `solid tetrahedron
facet normal 0 0 0
 outer loop
  vertex 0 0 0
  vertex 0 10 0
  vertex 10 0 0
 endloop
endfacet
facet normal 0 0 0
 outer loop
  vertex 0 0 0
  vertex 10 0 0
  vertex 0 0 10
 endloop
endfacet
facet normal 0 0 0
 outer loop
  vertex 0 0 0
  vertex 0 0 10
  vertex 0 10 0
 endloop
endfacet
facet normal 0 0 0
 outer loop
  vertex 10 0 0
  vertex 0 10 0
  vertex 0 0 10
 endloop
endfacet
endsolid tetrahedron`;

const tetrahedronObj = `v 0 0 0
v 10 0 0
v 0 10 0
v 0 0 10
f 1 3 2
f 1 2 4
f 1 4 3
f 2 3 4`;

describe("model file analysis", () => {
  it("recognises supported formats", () => {
    expect(getModelFormat("part.STL")).toBe("stl");
    expect(getModelFormat("fixture.obj")).toBe("obj");
    expect(getModelFormat("milling-part.stp")).toBe("step");
    expect(getModelFormat("drawing.pdf")).toBeNull();
  });

  it("derives dimensions, volume and triangle count from an ASCII STL file", async () => {
    const analysis = await analyseModelFile("test.stl", Buffer.from(tetrahedronStl));
    expect(analysis.format).toBe("stl");
    expect(analysis.dimensionsMm).toEqual({ x: 10, y: 10, z: 10 });
    expect(analysis.volumeCm3).toBeCloseTo(0.167, 3);
    expect(analysis.triangleCount).toBe(4);
  });

  it("derives dimensions, volume and triangle count from an OBJ file", async () => {
    const analysis = await analyseModelFile("test.obj", Buffer.from(tetrahedronObj));
    expect(analysis.format).toBe("obj");
    expect(analysis.dimensionsMm).toEqual({ x: 10, y: 10, z: 10 });
    expect(analysis.volumeCm3).toBeCloseTo(0.167, 3);
    expect(analysis.triangleCount).toBe(4);
  });

  it("rejects unsupported and oversized inputs", async () => {
    await expect(analyseModelFile("drawing.pdf", Buffer.from("not a CAD file"))).rejects.toThrow("STL, OBJ und STEP/STP");
    await expect(analyseModelFile("large.stl", Buffer.alloc(20 * 1024 * 1024 + 1))).rejects.toThrow("zu groß");
  });
});

