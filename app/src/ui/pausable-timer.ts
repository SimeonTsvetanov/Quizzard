// A timer that waits while it is paused (ui/toast.ts: a note with an action waits while hovered or focused, WCAG 2.2.1).

/**
 * Returns a timer that calls `onEnd` after `ms`, paused while `pause()` holds and resumed with the
 * remaining time on `resume()` — for toasts that wait while hovered or focused.
 */
export function pausableTimer(ms: number, onEnd: () => void): { pause: () => void; resume: () => void; cancel: () => void } {
  let remaining = ms;
  let startedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(onEnd, remaining);
  return {
    pause: () => {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      remaining -= Date.now() - startedAt;
    },
    resume: () => {
      if (timer !== undefined) return;
      startedAt = Date.now();
      timer = setTimeout(onEnd, Math.max(remaining, 0));
    },
    cancel: () => {
      clearTimeout(timer);
      timer = undefined;
    },
  };
}
