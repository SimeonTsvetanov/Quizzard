// Type boundary of the stage probe (like marking-probe.d.ts): the shell's `tsc` reads only this file, never the probe's
// sources; Vite bundles `src/play/stage-probe/index.ts` into the e2e build's own page (app/test/probe/stage.html).

/**
 * Mounts the probe into the page's main element (`data-miniapp="quiz"`); it draws each case it is sent as a
 * `stage-case` event.
 * @param root - the element
 * @param urls - where the media slides' files are
 */
export declare function mountStageProbe(root: HTMLElement, urls: Readonly<Record<"wide" | "tall" | "panorama" | "video" | "audio", string>>): void;
