// Build-time constants of "Play online" (app/vite.config.ts `define`): the room server's origin, from app.config
// `online.rooms` (the e2e build's is local). Not defined under Vitest: play/online-offer.ts then offers nothing.
declare const __QUIZZARD_ROOMS__: string | undefined;
// The switch of the earlier answers (app.config `online.earlierAnswers`); not defined under Vitest = off.
declare const __QUIZZARD_EARLIER__: "round" | "off" | undefined;
