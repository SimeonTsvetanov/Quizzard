/**
 * @simeonts/quizzard-quiz-online-core — "Play online" without a screen or a socket (docs/online/ARCHITECTURE.md §1, §4):
 * the protocol's messages and envelope, its limits, and the readers that check every frame. Pure: no DOM, no
 * `WebSocket`, no `fetch`, no `crypto`, no clock — the room, the host's device and the phone page hand those in.
 */
export * from "./protocol.ts";
export * from "./limits.ts";
export { readFrame, readHostDown, readHostUp, readPhoneDown, readPhoneUp } from "./guards.ts";
