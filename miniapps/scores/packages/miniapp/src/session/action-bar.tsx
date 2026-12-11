// The session's header buttons (Leaderboard, Clear session) — part of the game screen. "Add player" was
// one of them until 2026-11-25: on a phone the three did not fit beside the menu button, and the Add
// player card is on the screen anyway (Moni). They show their names as tooltips too, and render through a portal
// into the host's header slot (`Host.headerActions`, host.ts), so the host owns the header and the screen only fills its slot; the standalone header places the slot between its
// logo button and its Theme and Menu buttons (app-header.tsx), the same order as before the seam.
import type { Player } from "gg-counter-core";
import { Eraser, Trophy } from "lucide-react";
import { createPortal } from "react-dom";
import { Button } from "../components/ui/button";
import { t } from "../i18n";
import { LeaderboardDialog } from "../leaderboard/leaderboard-dialog";
import { useHost } from "../providers/host-provider";

/** What the session actions do; the main screen owns the state behind them. */
export interface SessionActions {
  onShare: () => void;
  /** Opens the "Clear session?" alert with "Scores only" checked (Reset scores buttons). */
  onRequestReset: () => void;
  /** Opens the "Clear session?" alert with "Players and scores" checked. */
  onRequestClear: () => void;
}

/** Props of {@link ActionBar}. */
export interface ActionBarProps {
  /** Button style: plain next to the title, on the fill colour in the compact header layout. */
  variant: "ghost" | "outline";
  /** State of the Leaderboard dialog. */
  leaderboard: { open: boolean; onOpenChange: (open: boolean) => void; players: readonly Player[] };
  actions: SessionActions;
}

/** Renders the session's icon buttons into the host's header slot. */
export function ActionBar({ variant, leaderboard, actions }: ActionBarProps): React.ReactPortal {
  const { headerActions } = useHost();
  return createPortal(
    <>
      <LeaderboardDialog
        {...leaderboard}
        onShare={actions.onShare}
        onRequestReset={actions.onRequestReset}
      >
        <Button variant={variant} size="icon" aria-label={t("app.header.leaderboard")} title={t("app.header.leaderboard")}>
          <Trophy aria-hidden />
        </Button>
      </LeaderboardDialog>

      <Button
        variant={variant}
        size="icon"
        onClick={actions.onRequestClear}
        aria-label={t("app.header.clear")}
        title={t("app.header.clear")}
        data-action="clear-session"
      >
        {/* The eraser, as the Answer sheet's "Clear game": ↻ is "Reset scores", which keeps the players (audit 2026-12-11 F-09). */}
        <Eraser aria-hidden />
      </Button>
    </>,
    headerActions,
  );
}
