// @vitest-environment jsdom
// The one Share flow (ui/share.ts): the title the device's sheet gets — the app's name by default, none when a caller
// asks for "" (chat apps print a title above the text, Moni 2026-12-14) — and the WhatsApp + Copy sheet when the
// device's sheet fails for any reason other than the person closing it, with the link on its own line.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../config.ts", () => ({ app: { name: "Quizmage" } }));
vi.mock("../i18n/index.ts", () => ({ t: (key: string) => key, languageUrl: () => "https://quizmage.com/", text: () => ({ tagline: "tagline" }) }));
vi.mock("./toast.ts", () => ({ showToast: vi.fn() }));
vi.mock("./dialog.ts", () => ({ openDialog: vi.fn(() => document.createElement("dialog")) }));
const { openDialog } = await import("./dialog.ts");
const { shareText } = await import("./share.ts");

/** Gives the page a share sheet that records what it was handed, or rejects with `error`. */
function sheet(error?: Error): ReturnType<typeof vi.fn> {
  const share = vi.fn((data: ShareData) => (error === undefined ? Promise.resolve(data) : Promise.reject(error)));
  Object.defineProperty(navigator, "share", { configurable: true, value: share });
  return share;
}

afterEach(() => {
  vi.clearAllMocks();
  Reflect.deleteProperty(navigator, "share");
  document.body.replaceChildren();
});

describe("shareText", () => {
  it("an empty title hands the sheet no title at all", async () => {
    const share = sheet();
    await expect(shareText("Result", { title: "" })).resolves.toBe("shared");
    expect(share).toHaveBeenCalledWith({ text: "Result" });
    expect(Object.keys(share.mock.calls[0]?.[0] as object)).not.toContain("title");
  });

  it("no title given: the app's name, with the link beside the text", async () => {
    const share = sheet();
    await shareText("Result", { url: "https://quizmage.com/bg/" });
    expect(share).toHaveBeenCalledWith({ title: "Quizmage", text: "Result", url: "https://quizmage.com/bg/" });
  });

  it("the sheet closed by the person is a cancel, and nothing else opens", async () => {
    sheet(new DOMException("closed", "AbortError"));
    await expect(shareText("Result")).resolves.toBe("cancelled");
    expect(openDialog).not.toHaveBeenCalled();
  });

  it("any other failure opens WhatsApp + Copy with the text and the link on its own line", async () => {
    sheet(new Error("not allowed"));
    const dialog = document.createElement("dialog");
    vi.mocked(openDialog).mockImplementationOnce((_id, _title, body) => { dialog.append(...body); return dialog; });
    const result = shareText("Result", { url: "https://quizmage.com/" });
    await vi.waitFor(() => { expect(openDialog).toHaveBeenCalledOnce(); });
    const whatsApp = dialog.querySelector("a")?.getAttribute("href");
    expect(whatsApp).toBe(`https://wa.me/?text=${encodeURIComponent("Result\nhttps://quizmage.com/")}`);
    dialog.dispatchEvent(new Event("close"));
    await expect(result).resolves.toBe("cancelled");
  });
});
