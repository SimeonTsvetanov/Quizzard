// A build-time constant: the room server's origin of "Play online" (app/vite.config.ts `define`, from app.config
// `online.rooms`; the e2e build's is local). Not defined under Vitest: play/online-offer.ts then offers nothing.
declare const __QUIZZARD_ROOMS__: string | undefined;
