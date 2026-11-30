// When a view's scene starts (heroes PLAN §3.1; review after H-08, 6): on the first layout after the view's first
// frame. The screen slot lays a view out as it enters the page and again a frame later, settled; a layout before
// that frame (a font that arrived, a resize) starts nothing, so a scene never measures a page still settling. Plus the
// timers a scene runs on, so its end stops every one.

/** The start of one view's scene. */
export interface SceneStart {
  /** Called with every layout of the view: starts the scene on the first one after the view's first frame. */
  layout(): void;
  /** Cancels a frame asked for; the scene will not start any more. */
  stop(): void;
}

/**
 * Creates the start of a view's scene.
 * @param isPlaying - whether the view plays a scene at all (`play` mode); `false` = nothing ever starts
 * @param start - starts the scene; called at most once
 */
export function sceneStart(isPlaying: boolean, start: () => void): SceneStart {
  // "new" before the first layout, "waiting" for the frame after it, "framed" once that frame has passed,
  // "started" once the scene runs (and from the start where nothing plays).
  let phase: "new" | "waiting" | "framed" | "started" = isPlaying ? "new" : "started";
  let frame = 0;
  return {
    layout() {
      if (phase === "new") {
        phase = "waiting";
        // Asked for before the screen slot's own next-frame layout, so it runs first and that layout starts the scene.
        frame = requestAnimationFrame(() => { phase = "framed"; });
      }
      if (phase !== "framed") return;
      phase = "started";
      start();
    },
    stop() {
      cancelAnimationFrame(frame);
      phase = "started";
    },
  };
}

/** A scene's timers: each removes itself when it has run; `clear()` stops those still waiting. */
export interface Timers {
  /** Runs `run` after `ms`. */
  later(ms: number, run: () => void): void;
  clear(): void;
}

/** Creates a scene's timers. */
export function createTimers(): Timers {
  const waiting = new Set<ReturnType<typeof setTimeout>>();
  return {
    later(ms, run) {
      const timer = setTimeout(() => {
        waiting.delete(timer);
        run();
      }, ms);
      waiting.add(timer);
    },
    clear() {
      for (const timer of waiting) clearTimeout(timer);
      waiting.clear();
    },
  };
}
