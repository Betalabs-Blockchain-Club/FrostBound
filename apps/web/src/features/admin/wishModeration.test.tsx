import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CommunityApi } from "../community/api.js";
import { WarningNotice } from "../community/WarningNotice.js";
import { WishModeration } from "./WishModeration.js";

describe("wish moderation", () => {
  it("shows its panel only when the API can list wishes", () => {
    expect(
      renderToStaticMarkup(<WishModeration api={{} as CommunityApi} />),
    ).toBe("");
    const html = renderToStaticMarkup(
      <WishModeration
        api={
          {
            listWishesForModeration: async () => ({ items: [], locked: [] }),
          } as never
        }
      />,
    );
    expect(html).toContain("All community wishes");
  });

  it("shows no warning until one is loaded", () => {
    expect(renderToStaticMarkup(<WarningNotice api={null} />)).toBe("");
  });
});
