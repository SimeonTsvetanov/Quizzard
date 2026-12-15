// QR codes as a function of their own (online SPEC B2): text → matrix → SVG. Not imported by anything yet
// (online PLAN §0a); the lobby, a quiz's share link or the exported page import it from here later.

export {
  encodeQr,
  type QrError,
  type QrErrorCode,
  type QrMatrix,
  type QrResult,
} from "./encode.js";
export { type QrMask } from "./mask.js";
export { QR_QUIET_ZONE, qrPathData, qrToSvg, type QrSvgOptions } from "./svg.js";
export { QR_MAX_BYTES, type QrVersion } from "./versions.js";
