// Whether this build of the player can take a `PlayerExtension` (online ARCHITECTURE §2). The exported one-file quiz is
// built with `__QP_STANDALONE__` defined (build.ts), so there this is `false`, terser folds it and every hook is dead
// code it drops; in the app and in the tests the name is never defined, so it is `true` (src/standalone-flag.d.ts).

/** `true` where an extension can plug in (the app, the tests); `false` in the exported one-file quiz. */
export const EXTENSIBLE: boolean = typeof __QP_STANDALONE__ === "undefined";
