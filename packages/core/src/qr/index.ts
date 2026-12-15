// QR codes as a function of their own (online SPEC B2): text → matrix → SVG. Its own entry,
// `@simeonts/quizzard-core/qr`, so only the code that draws one carries it: the online lobby (the quiz mini-app's
// play/online-host.ts); a quiz's share link or the exported page may import it from here later.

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
