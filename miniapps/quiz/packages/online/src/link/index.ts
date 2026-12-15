/**
 * `@simeonts/quizzard-quiz-online/link` — the wire of "Play online" (docs/online/ARCHITECTURE.md §1): the socket to a
 * room with its reconnects, and the request that opens a room. Shared by the host's session and the phone page; the only
 * part of the online packages that touches `WebSocket` and `fetch`.
 */
export { type CreateRequest, type CreateResult, type Fetch, CREATE_TIMEOUT_MS, createRoom } from "./create-room.ts";
export { type Link, type SocketLike, type Transport, type TransportHandlers, type TransportOptions, RECONNECT_BASE_MS, RECONNECT_CAP_MS, reconnectDelay, socketTransport } from "./transport.ts";
