// A build-time constant: `true` only in the exported one-file quiz (build.ts `define`), never defined anywhere else.
// game/extensible.ts turns it into `EXTENSIBLE`; game/state.ts `isSolo` reads it directly (online ARCHITECTURE §2).
declare const __QP_STANDALONE__: true | undefined;
