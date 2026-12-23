import { readdirSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DialogueButton, FrostyDialogue } from "./FrostyDialogue.js";
import { MOOD_PORTRAIT, PORTRAITS, portraitFor } from "./portraits.js";

const original = new URL("../../../public/assets/frosty/", import.meta.url);

describe("Frosty portraits", () => {
  it("has a bundled web copy for each of the four paintings", () => {
    const sources = readdirSync(original).filter((f) => f.endsWith(".png"));
    expect(sources).toHaveLength(Object.keys(PORTRAITS).length);
    for (const key of ["Cheerful", "Joyful", "Confused", "Surprised"])
      expect(sources.some((f) => f.startsWith(key))).toBe(true);
  });

  it("matches the expression to the meaning", () => {
    expect(MOOD_PORTRAIT.welcoming).toBe("cheerful");
    expect(MOOD_PORTRAIT.explaining).toBe("cheerful");
    expect(MOOD_PORTRAIT.celebrating).toBe("joyful");
    expect(MOOD_PORTRAIT.warning).toBe("surprised");
    expect(MOOD_PORTRAIT.surprised).toBe("surprised");
    expect(MOOD_PORTRAIT.thinking).toBe("confused");
    expect(MOOD_PORTRAIT.apologetic).toBe("confused");
    expect(portraitFor("celebrating")).toBe(PORTRAITS.joyful);
  });
});

describe("FrostyDialogue", () => {
  const html = (
    variant: "compact" | "standard" | "illustrated" | "instructional",
  ) =>
    renderToStaticMarkup(
      <FrostyDialogue
        label="Frosty explains"
        variant={variant}
        mood="celebrating"
        title="Well done"
        lead="First words."
        items={["One", "Two"]}
        notes={[{ label: "Note:", text: "careful", tone: "rubric" }]}
        actions={<DialogueButton onClick={() => {}}>Got it</DialogueButton>}
      />,
    );

  it("is a named dialog with the matching painting, text, list and button", () => {
    const markup = html("instructional");
    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-label="Frosty explains"');
    expect(markup).toContain(PORTRAITS.joyful);
    expect(markup).toContain('loading="lazy"');
    expect(markup).toContain("Well done");
    expect(markup).toContain("<li>One</li>");
    expect(markup).toContain("fb-fd__note--rubric");
    expect(markup).toContain("Got it");
  });

  it("keeps one identity across the four layouts", () => {
    for (const variant of [
      "compact",
      "standard",
      "illustrated",
      "instructional",
    ] as const) {
      const markup = html(variant);
      expect(markup).toContain(`fb-fd--${variant}`);
      expect(markup).toContain("fb-fd__paper");
    }
  });
});

describe("Frosty's animated mascot", () => {
  it("is not drawn inside the parchment", () => {
    for (const variant of [
      "compact",
      "standard",
      "illustrated",
      "instructional",
    ] as const) {
      const markup = renderToStaticMarkup(
        <FrostyDialogue label="x" variant={variant} />,
      );
      expect(markup).not.toContain("mascot");
      expect(markup).not.toContain(".gif");
    }
  });

  it("keeps the original GIF and a transparent copy for the launcher", () => {
    expect(readdirSync(original)).toContain(
      "Cheerful Snowman Lantern Animation.gif",
    );
    expect(
      readdirSync(new URL("../../assets/frosty/", import.meta.url)),
    ).toContain("ask-frosty.gif");
  });
});
