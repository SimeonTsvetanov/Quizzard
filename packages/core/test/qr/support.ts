// Test helpers for the QR module: the oracle (`qr` by paulmillr, 0.7.2, dev-only — online STACK §7) and a
// raster of a matrix for its decoder.

import { encodeQR } from "qr";
import { decodeQR } from "qr/decode.js";
import { QR_QUIET_ZONE } from "../../src/qr/index.js";

/** The oracle's module matrix at level M in byte mode, quiet zone removed; `mask` pins its mask choice. */
export function oracleModules(text: string, mask?: number): boolean[][] {
  // The oracle refuses border 0; one module of border is sliced off again.
  const raw = encodeQR(text, "raw", {
    ecc: "medium",
    encoding: "byte",
    border: 1,
    ...(mask === undefined ? {} : { mask }),
  });
  return raw.slice(1, -1).map((row) => row.slice(1, -1));
}

/** Reads a matrix (with a 4-module quiet zone added) back to text with the oracle's decoder. */
export function decodeModules(
  modules: readonly (readonly boolean[])[],
  pixelsPerModule = 4,
): string {
  const side = (modules.length + 2 * QR_QUIET_ZONE) * pixelsPerModule;
  const data = new Uint8Array(side * side * 4).fill(255);
  modules.forEach((row, y) => {
    row.forEach((isDark, x) => {
      if (!isDark) return;
      for (let dy = 0; dy < pixelsPerModule; dy++) {
        const top = (y + QR_QUIET_ZONE) * pixelsPerModule + dy;
        const left = (x + QR_QUIET_ZONE) * pixelsPerModule;
        data.fill(0, (top * side + left) * 4, (top * side + left + pixelsPerModule) * 4);
        // Restore alpha: only the colour channels are dark.
        for (let px = 0; px < pixelsPerModule; px++) data[(top * side + left + px) * 4 + 3] = 255;
      }
    });
  });
  return decodeQR({ width: side, height: side, data }, { format: "RGBA" });
}
