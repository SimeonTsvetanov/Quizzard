// QR matrix → SVG markup: one path for the dark modules on a light plate with the 4-module quiet zone
// (ISO/IEC 18004:2015 §6.3.8). Always dark on light, also in the dark theme (SPEC §4b).

import type { QrMatrix } from "./encode.js";

/** Width of the light margin around the symbol, in modules (ISO/IEC 18004:2015 §6.3.8). */
export const QR_QUIET_ZONE = 4;

/** Options of {@link qrToSvg}. */
export interface QrSvgOptions {
  /** Accessible name of the image, e.g. the address the code opens. */
  readonly label: string;
  /** Colour of the dark modules; give the token's resolved value. Default black. */
  readonly dark?: string;
  /** Colour of the plate and quiet zone; give the token's resolved value. Default white. */
  readonly light?: string;
}

// Black on white is what cameras read best; callers pass token values that stay dark on light.
const DEFAULT_DARK = "#000000";
const DEFAULT_LIGHT = "#ffffff";

/** Characters escaped in attribute values: the label and colours come from the caller. */
const XML_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Returns the `d` of one path covering exactly the dark modules, offset by the quiet zone: one rectangle
 * per horizontal run of dark modules (`M x y h n v1 h -n z`).
 * @param matrix - the symbol from `encodeQr`
 */
export function qrPathData(matrix: QrMatrix): string {
  const parts: string[] = [];
  matrix.modules.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (row[x] !== true) {
        x++;
        continue;
      }
      const start = x;
      while (row[x] === true) x++;
      parts.push(
        `M${String(start + QR_QUIET_ZONE)} ${String(y + QR_QUIET_ZONE)}h${String(x - start)}v1h-${String(x - start)}z`,
      );
    }
  });
  return parts.join("");
}

/**
 * Returns standalone SVG markup of the symbol: a light plate the size of the symbol plus quiet zone, one
 * dark path, `role="img"` with the label as its accessible name, crisp module edges and no fixed size
 * (the caller sizes it with CSS).
 * @param matrix - the symbol from `encodeQr`
 * @param options - accessible name and the two colours; every value is XML-escaped
 */
export function qrToSvg(matrix: QrMatrix, options: QrSvgOptions): string {
  const side = String(matrix.size + 2 * QR_QUIET_ZONE);
  const dark = escapeXml(options.dark ?? DEFAULT_DARK);
  const light = escapeXml(options.light ?? DEFAULT_LIGHT);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" role="img" aria-label="${escapeXml(options.label)}" shape-rendering="crispEdges">` +
    `<rect width="${side}" height="${side}" fill="${light}"/>` +
    `<path fill="${dark}" d="${qrPathData(matrix)}"/>` +
    `</svg>`
  );
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => XML_ESCAPES[character] ?? character);
}
