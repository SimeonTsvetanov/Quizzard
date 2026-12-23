/**
 * @simeonts/quizzard-quiz-agent-link — the link between the open Quiz creator and the relay (docs/agents/SPEC.md §4a,
 * §4b; services/agents) without a socket: the frames and their envelope, the limits, the readers that check every frame,
 * the pairing code, the device key and the shape of a sealed inbox quiz.
 * Pure: no DOM, no `WebSocket`, no `fetch`, no `crypto`, no clock — the app and the relay hand those in.
 */
export * from "./protocol.ts";
export * from "./limits.ts";
export * from "./code.ts";
export * from "./name.ts";
export * from "./seal.ts";
export { isLinkId, readAppUp, readFrame, readRelayDown, versionOf } from "./guards.ts";
