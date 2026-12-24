// Type boundary of the fill probe (like marking-probe.d.ts): the shell's `tsc` reads only this file, never the probe's
// sources; Vite bundles `src/wanted/fill-probe/index.ts` into the e2e build's own page (app/test/probe/filling.html).

/**
 * Shows the files a stored quiz waits for (`?quiz=<id>`), each with a picker that fills its place.
 * @param root - the page's main element
 */
export declare function mountFillProbe(root: HTMLElement): Promise<void>;
