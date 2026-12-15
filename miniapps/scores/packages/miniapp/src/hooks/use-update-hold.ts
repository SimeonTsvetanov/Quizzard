// Holds the host's automatic updates while something the screen keeps only in React state would be lost by a reload
// (Quizmage code review 2026-12-15: a tool left alone takes a waiting version by a reload of the page).
import { useEffect } from "react";
import { useHost } from "../providers/host-provider";

/**
 * Holds the host's updates while `isHeld` is true; the hold ends when it turns false or the caller unmounts.
 * @param isHeld - whether a reload now would lose something
 */
export function useUpdateHold(isHeld: boolean): void {
  const { holdUpdates } = useHost();
  useEffect(() => (isHeld ? holdUpdates() : undefined), [isHeld, holdUpdates]);
}
