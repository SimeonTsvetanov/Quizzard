// Type boundary of the /mascots playground (like miniapp.d.ts): the shell's `tsc` reads only this file, never the
// playground's sources; Vite bundles `src/play/mascots/index.ts` into the page's own entry (app/mascots/index.html).

/**
 * Mounts the playground into the page's main element (`data-miniapp="quiz"`).
 * @param root - the element
 */
export declare function mountMascots(root: HTMLElement): void;
