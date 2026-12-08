import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { app } from "../app.config.ts";
import { POLICY_TITLES, legalFills, placeholdersIn, policyBodyHtml, policyDescription, policyHeading } from "./legal.ts";
import { POLICY_PAGES, lastUpdatedDate } from "./seo.ts";

const legalDir = join(dirname(fileURLToPath(import.meta.url)), "..", "content", "legal");
const source = (slug: string): string => readFileSync(join(legalDir, `${slug}.md`), "utf8");
const fills = legalFills(app);

describe("policy texts (content/legal) — no template placeholder ever ships", () => {
  it("every Markdown file in content/legal is a policy page (optional pages wait in content/legal/optional)", () => {
    const files = readdirSync(legalDir).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).sort();
    expect(files).toEqual([...POLICY_PAGES].sort());
  });

  it.each(POLICY_PAGES)("%s uses only the generator's fills", (slug) => {
    const unknown = placeholdersIn(source(slug)).filter((p) => !(p in fills));
    expect(unknown).toEqual([]);
  });

  it.each(POLICY_PAGES)("%s renders to a page body without braces", (slug) => {
    const html = policyBodyHtml(slug, source(slug), fills);
    expect(html).not.toMatch(/[{}]/);
  });

  it.each(POLICY_PAGES)("%s has a real \"Last updated\" date", (slug) => {
    expect(lastUpdatedDate(source(slug))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it.each(POLICY_PAGES)("%s has one H1, its title, and a one-sentence description of at most 155 characters (audit §3.3)", (slug) => {
    const html = policyHeading(slug, POLICY_TITLES[slug], policyBodyHtml(slug, source(slug), fills));
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html.startsWith(`<h1>${POLICY_TITLES[slug].replace("&", "&amp;")}</h1>\n<p>Last updated: `)).toBe(true);
    const description = policyDescription(slug, source(slug), fills);
    expect(description.length).toBeLessThanOrEqual(155);
    expect(description).toContain(app.name);
    expect(description).not.toBe(`${POLICY_TITLES[slug]} for ${app.name}.`);
  });

  it("the legal notice names the author and country of app.config", () => {
    expect(source("legal-notice")).toContain(`**Provider:** ${app.author.name}, ${app.author.country}.`);
  });
});

describe("policyBodyHtml", () => {
  it("drops template comments, applies the fills and renders Markdown", () => {
    const html = policyBodyHtml("demo", "<!-- note {date} -->\n**{App}** — {base}", { "{App}": "Demo", "{base}": "/demo/" });
    expect(html).toBe("<p><strong>Demo</strong> — /demo/</p>\n");
  });

  it("fails with LEGAL_PLACEHOLDER while a placeholder or template instruction is left", () => {
    expect(() => policyBodyHtml("privacy.md", "Last updated: {date}\n{If API:} logs for {N} days", {})).toThrow(
      "LEGAL_PLACEHOLDER: privacy.md still has {date} {If API:} {N}",
    );
  });

  it("keeps the contact email out of the page text (data attributes for year.js)", () => {
    const html = policyBodyHtml("demo", "Write to {email}.", fills);
    expect(html).not.toContain(app.contact.email);
    expect(html).toContain(`data-email-domain="${app.contact.email.split("@")[1] ?? ""}"`);
  });

  it("the Privacy and Support pages answer from their own addresses, the others from the general contact", () => {
    const users = (slug: string): string[] => [...policyBodyHtml(slug, source(slug), fills).matchAll(/data-email-user="([^"]*)"/g)].map((match) => match[1] ?? "");
    const user = (address: string | undefined): string => (address ?? app.contact.email).split("@")[0] ?? "";
    expect(new Set(users("privacy"))).toEqual(new Set([user(app.contact.privacy)]));
    expect(new Set(users("support"))).toEqual(new Set([user(app.contact.support)]));
    expect(new Set([...users("terms"), ...users("legal-notice")])).toEqual(new Set([user(app.contact.email)]));
  });

  it("an app without those addresses uses the general contact everywhere", () => {
    const plain = legalFills({ ...app, contact: { email: "a@example.com" } });
    expect(plain["{privacy email}"]).toBe(plain["{email}"]);
    expect(plain["{support email}"]).toBe(plain["{email}"]);
  });
});

describe("the policy page's head and H1", () => {
  const withDescription = (text: string): string => `---\ndescription: ${text}\n---\n<!-- note -->\n**Privacy** — Last updated: 7 December 2026\n\nText.\n`;

  it("reads the description, fills it, and keeps the front matter out of the body", () => {
    expect(policyDescription("demo", withDescription("How {App} handles your data."), { "{App}": "Demo" })).toBe("How Demo handles your data.");
    expect(policyBodyHtml("demo", withDescription("How {App} works."), {})).toBe("<p><strong>Privacy</strong> — Last updated: 7 December 2026</p>\n<p>Text.</p>\n");
  });

  it("refuses a missing front matter, a long, unfinished or two-sentence description, or a placeholder left in it", () => {
    expect(() => policyDescription("a.md", "**Privacy** — Last updated: 1 May 2026\n", {})).toThrow(/^LEGAL_DESCRIPTION: a\.md starts with/);
    expect(() => policyDescription("a.md", withDescription(`${"x".repeat(155)}.`), {})).toThrow(/156 characters, at most 155/);
    expect(() => policyDescription("a.md", withDescription("No full stop"), {})).toThrow(/ends with a full stop/);
    expect(() => policyDescription("a.md", withDescription("One. Two."), {})).toThrow(/more than one sentence/);
    expect(() => policyDescription("a.md", withDescription("About {N} things."), {})).toThrow(/\{N\}/);
  });

  it("makes the bold title the one H1 and keeps the date line under it; refuses another first line or a second H1", () => {
    expect(policyHeading("t.md", "Terms & Conditions", "<p><strong>Terms &amp; Conditions</strong> — Last updated: 7 December 2026</p>\n<p>1.</p>")).toBe("<h1>Terms &amp; Conditions</h1>\n<p>Last updated: 7 December 2026</p>\n<p>1.</p>");
    expect(() => policyHeading("t.md", "Privacy", "<p>Privacy — Last updated: 7 December 2026</p>")).toThrow(/^LEGAL_HEADING: t\.md must start with/);
    expect(() => policyHeading("t.md", "Privacy", "<p><strong>Privacy</strong> — x</p><h1>More</h1>")).toThrow(/has a "# " heading/);
  });
});
