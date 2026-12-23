import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText, PlayerIdRow } from "./PlayerIdRow.js";

afterEach(() => vi.unstubAllGlobals());

describe("Player ID row", () => {
  it("shows the id read-only, with a labelled copy button", () => {
    const html = renderToStaticMarkup(<PlayerIdRow playerId="player_ab12" />);
    expect(html).toContain("Player ID");
    expect(html).toContain("player_ab12");
    expect(html).toContain('aria-label="Copy Player ID"');
    // Text in a <code>, never an input: it cannot be edited.
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<textarea");
    // The confirmation area exists but is empty until something is copied.
    expect(html).toContain('role="status"');
  });

  it("copies through the clipboard when it is available", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copyText("player_ab12")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("player_ab12");
  });

  it("falls back to the older route when the clipboard refuses", async () => {
    const select = vi.fn();
    const area = {
      value: "",
      style: {} as Record<string, string>,
      setAttribute: vi.fn(),
      select,
      remove: vi.fn(),
    };
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    vi.stubGlobal("document", {
      createElement: () => area,
      body: { append: vi.fn() },
      execCommand: vi.fn().mockReturnValue(true),
    });
    expect(await copyText("player_ab12")).toBe(true);
    expect(area.value).toBe("player_ab12");
    expect(select).toHaveBeenCalled();
    expect(area.remove).toHaveBeenCalled();
  });

  it("reports failure when nothing can copy", async () => {
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("document", {
      createElement: () => {
        throw new Error("no dom");
      },
    });
    expect(await copyText("player_ab12")).toBe(false);
  });
});
