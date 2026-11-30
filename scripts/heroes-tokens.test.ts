// The quiz player's heroes CSS passes the mini-app token check from day one (heroes PLAN §1.4). The
// player's own stylesheets are not under the Vite plugin's check (they reach the app through the creator's
// play.css, outside the player package), so this test runs the checker over src/heroes/styles itself. It
// lives here, not in the player's tests, because only the tools project may import scripts/.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkMiniAppCss, formatFinding, readCssFiles, shellTokens } from "./check-miniapp-tokens.ts";

const repo = (path: string): string => new URL(`../${path}`, import.meta.url).pathname;
const PLAYER = "miniapps/quiz/packages/player/src";

describe("the quiz player's heroes stylesheets", () => {
  it("pass the token check with Quizzard's tokens and the player's own (stage tokens, --qp-*): zero findings", () => {
    const defined = shellTokens(
      ["design/tokens.css", "app/src/generated/accent.css", `${PLAYER}/render/tokens.css`, `${PLAYER}/styles/frame.css`, `${PLAYER}/styles/panel.css`].map((file) => readFileSync(repo(file), "utf8")),
    );
    const styles = readCssFiles([repo(`${PLAYER}/heroes/styles`)]);
    expect(styles.length).toBeGreaterThanOrEqual(5);
    expect(checkMiniAppCss(styles, defined).map(formatFinding)).toEqual([]);
  });

  it("would catch a literal colour or an undefined token there (the check is not vacuous)", () => {
    const defined = shellTokens([readFileSync(repo("design/tokens.css"), "utf8")]);
    const findings = checkMiniAppCss([{ path: "figure.css", css: ".qh-x { fill: #fff; stroke: var(--qh-nowhere); }" }], defined);
    expect(findings.map((finding) => finding.code)).toEqual(["LITERAL_COLOR", "UNDEFINED_TOKEN"]);
  });
});
