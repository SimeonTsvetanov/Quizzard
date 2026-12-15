// Type boundary of the marking probe (like mascots.d.ts): the shell's `tsc` reads only this file, never the probe's
// sources; Vite bundles `src/play/marking-probe/index.ts` into the e2e build's own page (app/test/probe/marking.html).

/**
 * Mounts the marking probe into the page's main element (`data-miniapp="quiz"`).
 * @param root - the element
 */
export declare function mountMarkingProbe(root: HTMLElement): void;
