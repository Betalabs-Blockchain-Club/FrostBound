import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SHOP_PRODUCTS, type ShopId } from "./products.js";
import { ItemPicture, pictureOf } from "./shopArt.js";
import { AUTHORITATIVE_MARKET_CATALOGUE } from "../../../../api/src/modules/market/catalogue.js";

const CATEGORIES: Record<ShopId, string[]> = {
  "lights-shop": ["lighting", "lamp", "ceiling_light"],
  "ornament-shop": [
    "ornament",
    "cottage_trim",
    "tree_decor",
    "wall_art",
    "clock",
    "shelf_decor",
  ],
  "candy-shop": ["candy", "shelf_decor"],
  "market-stall": [
    "market_goods",
    "yard_decor",
    "sofa",
    "chair",
    "table",
    "coffee_table",
    "rug",
    "carpet",
    "shelf_decor",
    "bedding",
    "mirror",
    "wardrobe_accessory",
  ],
  "tree-lot": ["tree_decor", "bench", "sign", "fence", "yard_decor"],
};

describe("the five shop catalogues", () => {
  const byId = new Map(AUTHORITATIVE_MARKET_CATALOGUE.map((i) => [i.id, i]));

  it("sells every catalogue item in exactly one shop", () => {
    const sold = Object.values(SHOP_PRODUCTS)
      .flat()
      .map(([id]) => id);
    expect(new Set(sold).size).toBe(sold.length);
    expect([...sold].sort()).toEqual([...byId.keys()].sort());
  });

  it.each(Object.keys(SHOP_PRODUCTS) as ShopId[])(
    "%s sells only its own kind of thing",
    (shop) => {
      for (const [id] of SHOP_PRODUCTS[shop]) {
        const item = byId.get(id)!;
        expect(CATEGORIES[shop], id).toContain(item.category);
        expect(item.leaderboardPoints).toBe(0);
        expect(item.snowflakePrice).toBeGreaterThan(0);
      }
    },
  );
});

describe("shop pictures", () => {
  it("every product on sale shows a picture or a labelled fallback", () => {
    const empty: string[] = [];
    for (const [shop, products] of Object.entries(SHOP_PRODUCTS))
      for (const [id] of products) {
        const html = renderToStaticMarkup(
          createElement(ItemPicture, { id, name: `Item ${id}` }),
        );
        const showsImage = /<img [^>]*src="[^"]+"/.test(html);
        const showsFallback = html.includes("fb-shop__fallback");
        if (!(showsImage || showsFallback) || !html.includes(`Item ${id}`))
          empty.push(`${shop}:${id}`);
      }
    expect(empty).toEqual([]);
  });

  it("falls back to a symbol, never a broken image, when there is no file", () => {
    expect(pictureOf("not-a-real-product")).toBeUndefined();
    const html = renderToStaticMarkup(
      createElement(ItemPicture, { id: "not-a-real-product", name: "Mystery" }),
    );
    expect(html).toContain("fb-shop__fallback");
    expect(html).not.toContain("<img");
  });
});
