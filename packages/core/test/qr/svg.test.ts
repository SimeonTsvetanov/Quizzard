import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { QR_QUIET_ZONE, encodeQr, qrPathData, qrToSvg, type QrMatrix } from "../../src/qr/index.js";

/** A hand-made 3 × 3 matrix (not a QR code): enough to read the markup. */
const TINY: QrMatrix = {
  version: 1,
  mask: 0,
  size: 3,
  modules: [
    [true, true, false],
    [false, true, false],
    [true, false, true],
  ],
};

/** The modules a path covers, as "x,y" in symbol coordinates (quiet zone taken off). */
function coveredModules(d: string): Set<string> {
  const covered = new Set<string>();
  for (const [, x, y, width] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) {
    for (let offset = 0; offset < Number(width); offset++) {
      covered.add(
        `${String(Number(x) + offset - QR_QUIET_ZONE)},${String(Number(y) - QR_QUIET_ZONE)}`,
      );
    }
  }
  return covered;
}

function darkModules(matrix: QrMatrix): Set<string> {
  return new Set(
    matrix.modules.flatMap((row, y) =>
      row.flatMap((isDark, x) => (isDark ? [`${String(x)},${String(y)}`] : [])),
    ),
  );
}

describe("qrToSvg", () => {
  it("draws a tiny matrix as one path on a white plate", () => {
    expect(qrToSvg(TINY, { label: "Join the game" })).toMatchInlineSnapshot(
      `"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 11 11" role="img" aria-label="Join the game" shape-rendering="crispEdges"><rect width="11" height="11" fill="#ffffff"/><path fill="#000000" d="M4 4h2v1h-2zM5 5h1v1h-1zM4 6h1v1h-1zM6 6h1v1h-1z"/></svg>"`,
    );
  });

  it("keeps the 4-module quiet zone around the symbol", () => {
    const svg = qrToSvg(TINY, { label: "x" });
    expect(svg).toContain(
      `viewBox="0 0 ${String(3 + 2 * QR_QUIET_ZONE)} ${String(3 + 2 * QR_QUIET_ZONE)}"`,
    );
    const coordinates = [...qrPathData(TINY).matchAll(/M(\d+) (\d+)/g)].flatMap(([, x, y]) => [
      Number(x),
      Number(y),
    ]);
    expect(Math.min(...coordinates)).toBeGreaterThanOrEqual(QR_QUIET_ZONE);
  });

  it("uses the colours it is given and escapes every value", () => {
    const svg = qrToSvg(TINY, { label: `Join "A&B" <now>`, dark: "#1d1d1f", light: "#fbfbfd" });
    expect(svg).toContain('aria-label="Join &quot;A&amp;B&quot; &lt;now&gt;"');
    expect(svg).toContain('fill="#1d1d1f"');
    expect(svg).toContain('fill="#fbfbfd"');
    expect(qrToSvg(TINY, { label: "x", dark: `"/><script>` })).not.toContain("<script>");
  });

  it("has exactly one path", () => {
    const result = encodeQr("https://quizmage.com/join#482913");
    if (!result.ok) throw new Error(result.error.code);
    expect(qrToSvg(result.value, { label: "x" }).match(/<path /g)).toHaveLength(1);
  });

  // Property: the path covers exactly the dark modules of any encoded text. Replay with { seed, path }.
  it("covers exactly the dark modules", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (text) => {
        const result = encodeQr(text);
        if (!result.ok) throw new Error(result.error.code);
        expect(coveredModules(qrPathData(result.value))).toEqual(darkModules(result.value));
      }),
      { numRuns: 40 },
    );
  });
});
