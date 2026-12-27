/**
 * @simeonts/quizzard-quiz-online-core — "Play online" without a screen or a socket (docs/online/ARCHITECTURE.md §1, §4):
 * the protocol's messages and envelope, its limits, and the readers that check every frame; a question as a phone sees
 * it, whether an answer fits it, the answers grouped for marking, the results after the reveal, team names and the PIN;
 * the room as one pure step (`roomStep`) and the two client models (`phoneModel`, `hostModel`).
 * Pure: no DOM, no `WebSocket`, no `fetch`, no `crypto`, no clock — the room, the host's device and the phone page hand
 * those in.
 */
export * from "./protocol.ts";
export * from "./limits.ts";
export { readFrame, readHostDown, readHostUp, readPhoneDown, readPhoneUp } from "./guards.ts";
export * from "./phone-question.ts";
export * from "./given.ts";
export * from "./group.ts";
export * from "./results.ts";
export * from "./names.ts";
export * from "./pin.ts";
export { EMPTY_ROOM, rowsOf, rowsWritten } from "./room-data.ts";
export type { Attachment, CloseWhy, ConnectionId, Frozen, HashFor, HeldAnswer, MintFor, Out, RoomData, RoomEvent, RoomRow, RoomStepped, SeatRow, SocketRole, StoreOp, WipeWhy } from "./room-data.ts";
export { ROOM_JOINS_MAX, ROOM_ROWS_MAX, SEAT_RENAMES_MAX, joinsSpent, rowsSpent, wipeRows } from "./room-budget.ts";
export { roomStep } from "./room.ts";
export { ANSWER_ROW_PER_SAVE, type AnswerRows } from "./room-phone.ts";
export { afterShow, type ShowMove, type ShowPlace } from "./room-show.ts";
export { hostPictureOf, phonePictureOf } from "./room-view.ts";
export * from "./phone-model.ts";
export { earlierOn, questionsOn } from "./phone-answers.ts";
export type { ConfirmedAnswer, HandedIn, LateChange, PhoneSheet, RefusedChange } from "./phone-sheet.ts";
export type { LateAnswer, PhoneSheets } from "./phone-sheets.ts";
export * from "./phone-round.ts";
export * from "./host-model.ts";
