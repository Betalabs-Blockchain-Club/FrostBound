import { expect, test, type Page, type Route } from "@playwright/test";
import { COTTAGE_MANIFEST, DEFAULT_APPEARANCE } from "@frostbound/contracts";

const response = (data: unknown) => ({ data, requestId: "e2e" });

interface MockOptions {
  apiFailure?: boolean;
  ownedItems?: { itemId: string; quantity: number }[];
  /** Behave as a first login, so Frosty's welcome tour appears. */
  tour?: boolean;
}

const hex = (digit: string, length = 64) => `0x${digit.repeat(length)}`;
const receipt = (status: "confirmed" | "pending", digit: string) => ({
  receiptId: hex(digit),
  status,
  transactionHash: hex(digit),
  transactionUrl: `https://amoy.polygonscan.com/tx/${hex(digit)}`,
  contractAddress: hex("c", 40),
  contractUrl: `https://amoy.polygonscan.com/address/${hex("c", 40)}`,
  blockNumber: status === "confirmed" ? 12345678 : null,
  confirmedAt: status === "confirmed" ? "2026-12-14T10:00:00.000Z" : null,
  event: {
    name: "PurchaseRecorded",
    purchaseId: hex(digit),
    refundId: null,
    playerReference: hex("2"),
    itemReference: hex("3"),
    snowflakes: 40,
    at: 1797242400,
    schemaVersion: 1,
  },
});
/** Sample data: these hashes exist on no chain. */
const PURCHASES = {
  enabled: true,
  chainId: 80002,
  entries: [
    ["warm_lantern", "Warm Lantern", "confirmed", "a"],
    ["pine_wreath", "Pine Wreath", "pending", "b"],
  ].map(([itemId, itemName, status, digit]) => ({
    id: itemId,
    itemId,
    itemName,
    snowflakes: 40,
    purchasedAt: "2026-12-14T09:59:00.000Z",
    receipt: receipt(status as "confirmed" | "pending", digit!),
    refund: null,
  })),
};

async function mockServices(
  page: Page,
  { apiFailure = false, ownedItems = [], tour = false }: MockOptions = {},
) {
  if (!tour) {
    // A returning player: the welcome tour stays out of the way.
    await page.addInitScript(() =>
      localStorage.setItem("frostbound.frosty.v1.student_e2e", "completed"),
    );
  }
  const missingAuthHeaders: string[] = [];
  await page.route("**/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (
      !["/v1/features", "/v1/catalogue", "/v1/item-catalogue"].includes(path) &&
      !route.request().headers().authorization
    ) {
      missingAuthHeaders.push(path);
    }
    if (path.startsWith("/v1/visitors/cottages/")) {
      await route.fulfill({
        status: 403,
        json: {
          error: {
            code: "COTTAGE_VISITS_PRIVATE",
            message: "This cottage is private.",
          },
          requestId: "e2e",
        },
      });
      return;
    }
    if (apiFailure && path === "/v1/inventory") {
      await route.fulfill({
        status: 503,
        json: {
          error: {
            code: "TEST_DOWN",
            message: "Test inventory service unavailable",
          },
          requestId: "e2e",
        },
      });
      return;
    }
    if (path === "/v1/me/purchases") {
      await route.fulfill({ json: response(PURCHASES) });
      return;
    }
    if (path.startsWith("/v1/me/purchases/receipts/")) {
      await route.fulfill({
        json: response({
          verified: true,
          message: "The chain holds exactly this receipt.",
          checkedAt: "2026-12-14T10:00:00.000Z",
        }),
      });
      return;
    }
    if (path === "/v1/me") {
      await route.fulfill({
        status: 200,
        json: response({
          player: {
            id: "student_e2e",
            displayName: "Winter Student",
            avatarId: "avatar_01",
            eligibilityStatus: "eligible",
            accountStatus: "active",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
          onboardingComplete: true,
        }),
      });
      return;
    }
    if (path === "/v1/features") {
      await route.fulfill({
        status: 200,
        json: response({
          optional: {
            postOffice: false,
            secretSanta: false,
            kitchen: false,
            cottageVisiting: true,
            chainIndexer: false,
          },
        }),
      });
      return;
    }
    if (path === "/v1/inventory") {
      await route.fulfill({
        status: 200,
        json: response({
          playerId: "student_e2e",
          ownedItems,
          resources: [{ resource: "snowflakes", quantity: 37 }],
        }),
      });
      return;
    }
    if (path.startsWith("/v1/quests/daily/")) {
      await route.fulfill({
        status: 200,
        json: response({
          locality: path.split("/").at(-1),
          date: "2026-12-12",
          resetsAt: "2026-12-13T00:00:00.000Z",
          quests: [],
          shortage: null,
        }),
      });
      return;
    }
    if (path === "/v1/me/avatar") {
      await route.fulfill({
        status: 200,
        json: response(DEFAULT_APPEARANCE),
      });
      return;
    }
    if (path === "/v1/me/avatar/outfits") {
      await route.fulfill({ status: 200, json: response([]) });
      return;
    }
    if (path === "/v1/me/cottage") {
      await route.fulfill({
        status: 200,
        json: response({
          cottageVersion: COTTAGE_MANIFEST.cottageVersion,
          cottageId: "cottage_student_e2e",
          houseModelId: "porch-front-cottage",
          visitVisibility: "private",
          anchors: Object.fromEntries(
            COTTAGE_MANIFEST.anchors.map(({ id }) => [id, null]),
          ),
          updatedAt: null,
        }),
      });
      return;
    }
    if (path === "/v1/activities") {
      await route.fulfill({
        status: 200,
        json: response({
          activities: [],
          balances: [{ resource: "snowflakes", quantity: 37 }],
          resetWindow: {
            timezone: "UTC",
            bucketDate: "2026-12-12",
            resetsAt: "2026-12-13T00:00:00.000Z",
          },
        }),
      });
      return;
    }
    if (path === "/v1/quests/today") {
      await route.fulfill({
        status: 200,
        json: response({
          quests: [],
          resetWindow: {
            timezone: "UTC",
            bucketDate: "2026-12-12",
            resetsAt: "2026-12-13T00:00:00.000Z",
          },
        }),
      });
      return;
    }
    if (path === "/v1/admin/context") {
      await route.fulfill({
        status: 403,
        json: {
          error: {
            code: "STAFF_ROLE_REQUIRED",
            message: "Staff role required",
          },
          requestId: "e2e",
        },
      });
      return;
    }
    if (path === "/v1/leaderboards") {
      await route.fulfill({
        status: 200,
        json: response({
          generatedAt: "2026-12-12T00:00:00.000Z",
          scoringRule: "Free play only",
          tieBreakRule: "Earlier",
          entries: [
            ["Holly", 120],
            ["Winter Student", 95],
            ["Juniper", 60],
          ].map(([displayNameOrAlias, lifetimeSpent], index) => ({
            rank: index + 1,
            playerId: `player_${index}`,
            displayNameOrAlias,
            avatarId: "avatar_02",
            level: 2,
            title: "Explorer",
            lifetimeSpent,
            achievementCount: 2 - Math.min(index, 2),
          })),
        }),
      });
      return;
    }
    if (path === "/v1/wishes") {
      await route.fulfill({
        status: 200,
        json: response({
          items: [
            "Snow for every rooftop",
            "Cocoa with friends",
            "A cosy winter break",
          ].map((content, index) => ({
            id: `wish_${index}`,
            content,
            visibility: "anonymous_public",
            createdAt: "2026-12-12T00:00:00.000Z",
          })),
        }),
      });
      return;
    }
    if (path === "/v1/achievements/me") {
      await route.fulfill({
        status: 200,
        json: response({ achievements: [] }),
      });
      return;
    }
    if (path === "/v1/tree/state") {
      await route.fulfill({
        status: 200,
        json: response({
          eligiblePlayers: 1,
          communityLevel: 1,
          averageLevel: 1,
          nextStageAt: 6,
          totalContributionsCount: 0,
          currentStage: 1,
          visualStateId: "seedling",
          milestones: [],
          nextMilestone: null,
        }),
      });
      return;
    }
    if (path === "/v1/catalogue" || path === "/v1/item-catalogue") {
      await route.fulfill({
        status: 200,
        json: response({
          items: [
            {
              id: "e2e-ornament",
              name: "Test Ornament",
              description: "Isolated browser test catalogue item.",
              category: "ornament",
              assetId: "snowflake-ornament",
              compatibleAnchorIds: [],
              enabled: true,
              scope: "cottage",
              snowflakePrice: 1,
              priceWei: "5000000000000000",
              leaderboardPoints: 0,
              limitedStock: false,
            },
          ],
          snowflakeRateWei: "0",
          chainId: 80002,
          pricingNote: "Read only test catalogue",
        }),
      });
      return;
    }
    await route.fulfill({ status: 200, json: response({ items: [] }) });
  });
  return missingAuthHeaders;
}

async function enterVillage(page: Page, path = "/", { tour = false } = {}) {
  const missingAuthHeaders = await mockServices(page, { tour });
  await page.goto(`/e2e/harness.html?path=${encodeURIComponent(path)}`);
  await expect(
    page.getByRole("heading", { name: "Winter Village" }),
  ).toBeVisible();
  await expect(page.locator(".fb-3d-world canvas")).toBeAttached();
  return missingAuthHeaders;
}

test("authenticated entry is the original 3D village with account HUD", async ({
  page,
}) => {
  const missingAuthHeaders = await enterVillage(page);
  await expect(page.getByLabel("Your village account")).toContainText(
    "Snowflakes: 37",
  );
  await expect(page.getByLabel("Your village account")).toContainText(
    "Inventory: 0",
  );
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toHaveCount(0);
  await expect(page.locator(".fb-3d-hotspot[data-location-id]")).toHaveCount(
    21,
  );
  expect(missingAuthHeaders).toEqual([]);
});

test("movement controls remain available and every physical hotspot enters its Polyfork model", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await enterVillage(page);
  const world = page.getByLabel("Village exploration controls");
  await world.focus();
  await page.keyboard.down("w");
  await page.waitForTimeout(250);
  await page.keyboard.up("w");
  for (const hotspot of [
    "common-tree",
    "candy-shop",
    "ornament-shop",
    "lights-shop",
    "market-stall",
    "tree-lot",
    "ice-rink",
    "reindeer-stable",
    "post-office",
    "hot-cocoa-stand",
  ]) {
    await page
      .locator(`[data-location-id="${hotspot}"]`)
      .dispatchEvent("click");
    await expect(
      page.locator(".fb-3d-world"),
      `Failed focused transition for ${hotspot} at ${page.url()}`,
    ).toHaveAttribute("data-focused-location-id", hotspot);
    const expectedAssets: Record<string, string> = {
      "common-tree": "village-christmas-tree.glb",
      "candy-shop": "candy-shop.glb",
      "ornament-shop": "ornament-shop.glb",
      "lights-shop": "christmas-lights-shop.glb",
      "market-stall": "christmas-market-stall.glb",
      "tree-lot": "tree-lot-stand.glb",
      "ice-rink": "ice-rink-tile.glb",
      "reindeer-stable": "reindeer-stable.glb",
      "post-office": "letters-to-santa-mailbox.glb",
      "hot-cocoa-stand": "hot-cocoa-stand.glb",
    };
    await expect(page.locator(".fb-3d-world")).toHaveAttribute(
      "data-focused-asset",
      expectedAssets[hotspot],
    );
    await expect(page.locator(".fb-3d-location-panel")).toHaveCount(0);
    await page.getByRole("button", { name: "Back to Village" }).click();
    await expect(page.locator(".fb-3d-world")).not.toHaveAttribute(
      "data-focused-location-id",
      /.+/,
    );
    await expect(page).toHaveURL(/\/village$/);
    await expect(page.locator(".fb-3d-hotspot[data-location-id]")).toHaveCount(
      21,
    );
  }
  expect(pageErrors).toEqual([]);
});

test("mobile joystick changes and clears the village movement input", async ({
  page,
}) => {
  if ((page.viewportSize()?.width ?? 0) > 600) test.skip();
  await enterVillage(page);
  const joystick = page.getByRole("button", { name: "Touch movement control" });
  await expect(joystick).toBeVisible();
  const bounds = await joystick.boundingBox();
  if (!bounds) throw new Error("Mobile joystick has no layout bounds.");
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width * 0.8,
    bounds.y + bounds.height / 2,
  );
  await expect
    .poll(async () =>
      Number(
        await page
          .locator(".fb-3d-world canvas")
          .getAttribute("data-move-right"),
      ),
    )
    .toBeGreaterThan(0.1);
  await page.mouse.up();
  await expect(page.locator(".fb-3d-world canvas")).toHaveAttribute(
    "data-move-right",
    "0",
  );
});

test("every focused-environment GLB is served from the local Polyfork kit", async ({
  page,
}) => {
  const mapping = [
    "village-christmas-tree.glb",
    "candy-shop.glb",
    "ornament-shop.glb",
    "christmas-lights-shop.glb",
    "christmas-market-stall.glb",
    "tree-lot-stand.glb",
    "ice-rink-tile.glb",
    "rink-board-run.glb",
    "pair-of-ice-skates.glb",
    "reindeer-stable.glb",
    "letters-to-santa-mailbox.glb",
    "hot-cocoa-stand.glb",
    "porch-front-cottage.glb",
  ];
  for (const filename of mapping) {
    const assetResponse = await page.request.get(
      `/assets/polyfork/kit-christmas-village-fbc27a/${filename}`,
    );
    expect(assetResponse.ok(), `${filename} should be a local GLB asset`).toBe(
      true,
    );
    expect((await assetResponse.body()).byteLength).toBeGreaterThan(12);
  }
});

test("cottage and market focused environments include their Polyfork surroundings", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium");
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await enterVillage(page);

  const cottageAssetResponses = Promise.all(
    ["terrain.glb", "front-yard-fir-tree.glb"].map((filename) =>
      page.waitForResponse(
        (response) =>
          response.url().endsWith(`/${filename}`) && response.status() === 200,
      ),
    ),
  );
  await page.getByText("Village guide", { exact: true }).click();
  await page.locator('[data-destination="your-cottage"]').click();
  await cottageAssetResponses;
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-focused-location-id",
    "your-cottage",
  );
  const cottageAssets = await page
    .locator(".fb-3d-world")
    .getAttribute("data-focused-assets");
  expect(cottageAssets).toContain("terrain.glb");
  // Decorations are the owner's to add; none come with the house.
  expect(cottageAssets).not.toContain("porch-rail-garland-run.glb");
  expect(cottageAssets).toContain("front-yard-fir-tree.glb");
  await page.waitForTimeout(1_200);
  await page.screenshot({ path: testInfo.outputPath("phase7-cottage.png") });

  await page.getByRole("button", { name: "Back to Village" }).click();
  await page
    .locator('[data-location-id="market-stall"]')
    .dispatchEvent("click");
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-focused-location-id",
    "market-stall",
  );
  const marketAssets = await page
    .locator(".fb-3d-world")
    .getAttribute("data-focused-assets");
  expect(
    marketAssets
      ?.split(",")
      .filter((file) => file === "christmas-market-stall.glb"),
  ).toHaveLength(3);
  expect(marketAssets).toContain("terrain.glb");
  expect(marketAssets).toContain("picket-fence-run.glb");
  expect(marketAssets).toContain("big-wrapped-present.glb");
  await page.waitForTimeout(1_200);
  await page.screenshot({ path: testInfo.outputPath("phase7-market.png") });

  expect(pageErrors).toEqual([]);
});

async function openSurface(page: Page, action: string, title: string) {
  const hotspot = page.getByRole("button", { name: action, exact: true });
  await expect(hotspot).toBeVisible({ timeout: 30_000 });
  await hotspot.click();
  const surface = page.getByRole("dialog", { name: title });
  await expect(surface).toBeVisible();
  await surface.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
  const [world, sheet] = await Promise.all([
    page.locator(".fb-3d-world").boundingBox(),
    surface.boundingBox(),
  ]);
  if (!world || !sheet) throw new Error(`${title} surface has no layout.`);
  expect(sheet.y).toBeGreaterThanOrEqual(world.y);
  expect(sheet.y + sheet.height).toBeLessThanOrEqual(
    world.y + world.height + 1,
  );
  return surface;
}

async function expectNothingBelowViewport(page: Page) {
  const layout = await page.evaluate(() => ({
    documentHeight: Math.max(
      document.documentElement.scrollHeight,
      document.body.scrollHeight,
    ),
    windowHeight: window.innerHeight,
    worldBottom:
      document.querySelector(".fb-3d-world")?.getBoundingClientRect().bottom ??
      0,
  }));
  expect(layout.documentHeight).toBeLessThanOrEqual(layout.windowHeight);
  expect(layout.worldBottom).toBeLessThanOrEqual(layout.windowHeight + 1);
  await expect(page.locator(".fb-3d-feature-panel")).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Switch village feature" }),
  ).toHaveCount(0);
}

test("a shop is entered only with its Browse the shop button, never by clicking the scene", async ({
  page,
}) => {
  test.setTimeout(240_000);
  for (const size of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    await enterVillage(page);
    await page
      .locator('[data-location-id="candy-shop"]')
      .dispatchEvent("click");
    await expect(page.locator(".fb-3d-world")).toHaveAttribute(
      "data-focused-location-id",
      "candy-shop",
    );
    await page.waitForTimeout(2_500); // the model, then the camera settling
    const canvasBox = await page.locator(".fb-3d-world canvas").boundingBox();
    if (!canvasBox) throw new Error("The focused canvas has no bounds.");
    const button = page
      .getByRole("button", { name: "Browse the shop", exact: true })
      .first();
    await expect(button).toBeVisible();
    // The button follows the shop on screen: wait for it to stop moving, and
    // read where it is again just before each click.
    await page.waitForTimeout(6_000);
    for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      for (const fy of [0.15, 0.35, 0.55, 0.75, 0.9]) {
        const x = canvasBox.x + canvasBox.width * fx;
        const y = canvasBox.y + canvasBox.height * fy;
        // Every "Browse the shop" control: the marker on the shop and the
        // button below it.
        const boxes = await page
          .getByRole("button", { name: "Browse the shop", exact: true })
          .evaluateAll((elements) =>
            elements.map((element) => {
              const r = element.getBoundingClientRect();
              return { x: r.x, y: r.y, width: r.width, height: r.height };
            }),
          );
        const onButton = boxes.some(
          (box) =>
            x > box.x - 40 &&
            x < box.x + box.width + 40 &&
            y > box.y - 40 &&
            y < box.y + box.height + 60, // a label hangs below
        );
        const onHud = await page.evaluate(
          ([px, py]) => {
            const hit = document.elementFromPoint(px, py);
            return Boolean(hit && !hit.closest("canvas"));
          },
          [x, y] as [number, number],
        );
        if (onButton || onHud) continue; // those belong to real controls
        await page.mouse.click(x, y);
        await expect(
          page.getByTestId("shop-money"),
          `${size.width}x${size.height} click at ${fx},${fy}`,
        ).toHaveCount(0);
      }
    }

    await button.click();
    await expect(page.getByTestId("shop-money")).toBeVisible();
  }
});

test("a shop hotspot opens the shop inside the viewport and returns without reloading the Canvas", async ({
  page,
}) => {
  await enterVillage(page);
  const canvas = page.locator(".fb-3d-world canvas");
  // The canvas starts at the browser's 300px before the view sizes it.
  await expect.poll(() => canvas.getAttribute("width")).not.toBe("300");
  const identity = await canvas.evaluate(
    (node) => (node as HTMLCanvasElement).width,
  );
  const loadedModel = page.waitForResponse(
    (response) =>
      response.url().endsWith("/candy-shop.glb") && response.status() === 200,
  );
  await page.locator('[data-location-id="candy-shop"]').dispatchEvent("click");
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-focused-location-id",
    "candy-shop",
  );
  await loadedModel;
  await page.waitForTimeout(800);
  const cameraBefore = await canvas.screenshot();
  const canvasBounds = await canvas.boundingBox();
  if (!canvasBounds) throw new Error("Focused model canvas has no bounds.");
  await page.mouse.move(
    canvasBounds.x + canvasBounds.width / 2,
    canvasBounds.y + canvasBounds.height * 0.75,
  );
  await page.mouse.down();
  await page.mouse.move(
    canvasBounds.x + canvasBounds.width / 2 + 90,
    canvasBounds.y + canvasBounds.height * 0.75 + 35,
    { steps: 5 },
  );
  await page.mouse.up();
  const cameraAfter = await canvas.screenshot();
  expect(cameraBefore.equals(cameraAfter)).toBe(false);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Browse the shop", exact: true })
    .first()
    .click();
  await expect(page.getByTestId("shop-money")).toBeVisible();
  await expectNothingBelowViewport(page);
  await page.getByRole("button", { name: "Leave shop" }).click();
  await expect(page.getByTestId("shop-money")).toHaveCount(0);
  expect(
    await canvas.evaluate((node) => (node as HTMLCanvasElement).width),
  ).toBe(identity);
  await page.getByRole("button", { name: "Back to Village" }).click();
  await expect(page.locator(".fb-3d-world")).not.toHaveAttribute(
    "data-focused-location-id",
    /.+/,
  );
  await page.locator('[data-location-id="common-tree"]').dispatchEvent("click");
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-focused-asset",
    "village-christmas-tree.glb",
  );
  await page.goBack();
  await expect(page).toHaveURL(/\/village$/);
  await expect(page.locator(".fb-3d-world")).not.toHaveAttribute(
    "data-focused-location-id",
    /.+/,
  );
});

test("the village guide routes every feature into its own 3D environment", async ({
  page,
}) => {
  // Eleven rooms and close-ups, drawn in software.
  test.slow();
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await enterVillage(page, "/diary");
  const destinations: [string, string, string][] = [
    [
      "Christmas Market Stall",
      "/shops/market-stall",
      "village-location:market-stall",
    ],
    ["Inventory", "/inventory", "room:inventory"],
    ["Diary", "/diary", "room:diary"],
    ["Wishing Well", "/wishes", "room:wishing-well"],
    ["Leaderboard & Achievements", "/leaderboard", "room:leaderboard"],
    ["Village Tree", "/tree", "village-location:common-tree"],
    ["Observatory", "/observatory", "room:observatory"],
    ["Community", "/community", "room:community"],
    ["Profile", "/profile", "room:profile"],
    ["Purchase History", "/purchases", "room:treasury"],
    [
      "Visit a public cottage",
      "/visit-cottage",
      "village-location:neighbour-cottage",
    ],
  ];
  for (const [label, path, environment] of destinations) {
    await page.getByText("Village guide").click();
    await page
      .getByRole("navigation", { name: "Village features" })
      .getByRole("button", { name: label, exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`${path.replaceAll("/", "\\/")}$`));
    await expect(
      page.locator(".fb-3d-world"),
      `${path}: ${pageErrors.join(" | ")}`,
    ).toHaveAttribute("data-environment", environment);
    await expect(page.locator(".fb-3d-world canvas")).toBeAttached();
    await expectNothingBelowViewport(page);
  }
  expect(pageErrors).toEqual([]);
});

test("direct old feature URLs stay inside the village and unauthenticated users cannot enter", async ({
  page,
}) => {
  await enterVillage(page, "/diary");
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-room-id",
    "diary",
  );
  await openSurface(page, "Open your diary", "Your Diary");
  await page.goto("/e2e/harness.html?path=%2Fmarket&mode=signed-out");
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
  await expect(page.locator(".fb-3d-world")).toHaveCount(0);
});

test("disabled optional routes expose only their feature gate inside the village", async ({
  page,
}) => {
  await enterVillage(page, "/secret-santa");
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-focused-location-id",
    "santas-sack",
  );
  const gate = await openSurface(
    page,
    "Open the Secret Santa satchel",
    "Secret Santa",
  );
  await expect(gate).toContainText("not enabled for the current event");
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toHaveCount(0);
  await expectNothingBelowViewport(page);
});

test("account API failures are visible and do not prevent exploration", async ({
  page,
}) => {
  await mockServices(page, { apiFailure: true });
  await page.goto("/e2e/harness.html?path=%2F");
  await expect(
    page.getByRole("heading", { name: "Winter Village" }),
  ).toBeVisible();
  await expect(page.getByText(/account summary unavailable/i)).toBeVisible();
  await expect(page.locator(".fb-3d-world canvas")).toBeAttached();
});

test("cottage visits remain optional and the server controls visit access", async ({
  page,
}) => {
  await enterVillage(page);
  await page.getByText("Village guide").click();
  await page.getByRole("button", { name: "Visit a public cottage" }).click();
  const visit = await openSurface(
    page,
    "Knock on a neighbour's door",
    "Visit a cottage",
  );
  await visit.getByLabel("Player ID").fill("private_student");
  await visit
    .getByRole("button", { name: "Visit cottage", exact: true })
    .click();
  await expect(visit.getByRole("alert")).toContainText(
    "This cottage is private",
  );
});

const PHASE8_ENVIRONMENTS = [
  {
    name: "inventory",
    path: "/inventory",
    room: "inventory",
    action: "Open your storage shelves",
    title: "Inventory",
    expectText: "Test Ornament",
  },
  {
    name: "diary",
    path: "/diary",
    room: "diary",
    action: "Open your diary",
    title: "Your Diary",
    expectText: "Save privately",
  },
  {
    name: "wishing-well",
    path: "/wishes",
    room: "wishing-well",
    action: "Make a wish at the well",
    title: "Wishing Well",
    expectText: "Leave this wish",
  },
  {
    name: "leaderboard",
    path: "/leaderboard",
    room: "leaderboard",
    action: "Inspect Hall of Fame",
    title: "Hall of Fame",
    expectText: "Holly",
  },
  {
    name: "observatory",
    path: "/observatory",
    room: "observatory",
    action: "Look through the telescope",
    title: "Transaction Observatory",
    expectText: "Live chain indexing is disabled",
  },
  {
    name: "community",
    path: "/community",
    room: "community",
    action: "Read the village notice board",
    title: "Community wishes",
    expectText: "No public wishes yet",
  },
  {
    name: "purchase-history",
    path: "/purchases",
    room: "treasury",
    action: "Open your receipts",
    title: "Purchase History",
    expectText: "Warm Lantern",
  },
] as const;

for (const environment of PHASE8_ENVIRONMENTS) {
  test(`phase 8: ${environment.name} is a dedicated 3D environment with an in-world surface`, async ({
    page,
  }, testInfo) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const mobile = testInfo.project.name.startsWith("mobile");
    await mockServices(page, {
      ownedItems: [{ itemId: "e2e-ornament", quantity: 2 }],
    });
    await page.goto(
      `/e2e/harness.html?path=${encodeURIComponent(environment.path)}`,
    );
    const world = page.locator(".fb-3d-world");
    await expect(world).toHaveAttribute("data-room-id", environment.room);
    await expect(world).not.toHaveAttribute("data-focused-location-id", /.+/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: environment.action, exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await expectNothingBelowViewport(page);
    await page.waitForTimeout(1_800);
    await page.screenshot({
      path: `docs/screenshots/phase8-${environment.name}${mobile ? "-mobile" : ""}.png`,
    });

    const surface = await openSurface(
      page,
      environment.action,
      environment.title,
    );
    await expect(surface).toContainText(environment.expectText);
    await expectNothingBelowViewport(page);
    if (!mobile) {
      await page.waitForTimeout(500);
      await page.screenshot({
        path: `docs/screenshots/phase8-${environment.name}-surface.png`,
      });
    }
    await surface
      .getByRole("button", { name: `Close ${environment.title}` })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Back to Village" }).click();
    await expect(page).toHaveURL(/\/village$/);
    await expect(world).toHaveAttribute("data-environment", "village");
    await expect(page.locator(".fb-3d-hotspot[data-location-id]")).toHaveCount(
      21,
    );
    await expectNothingBelowViewport(page);
    expect(pageErrors).toEqual([]);
  });
}

test("the Inventory button opens the panel with what the player owns", async ({
  page,
}) => {
  await mockServices(page, {
    ownedItems: [{ itemId: "e2e-ornament", quantity: 2 }],
  });
  await page.goto("/e2e/harness.html?path=%2Fvillage");
  await expect(page.getByRole("button", { name: /Refresh/ })).toHaveCount(0);
  const button = page.getByRole("button", { name: "Inventory: 2" });
  const panel = page.getByRole("dialog", { name: "Inventory" });
  // From the village, and again after closing it in the inventory room.
  for (let visit = 0; visit < 2; visit++) {
    await button.click({ timeout: 30_000 });
    await expect(panel).toContainText("Owned · 2", { timeout: 30_000 });
    await page.getByRole("button", { name: "Close Inventory" }).click();
    await expect(panel).toHaveCount(0);
  }
});

test("Frosty moves clear of an open panel, stays one unit, and returns when it closes", async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  await mockServices(page, {
    ownedItems: [{ itemId: "e2e-ornament", quantity: 2 }],
  });
  const button = page.getByRole("button", { name: "Inventory: 2" });
  const panel = page.getByRole("dialog", { name: "Inventory" });
  const launcher = page.locator(".fb-frosty-launcher");
  type Box = { x: number; y: number; width: number; height: number };
  const box = (locator: ReturnType<Page["locator"]>) =>
    locator.evaluate((element): Box => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    });
  const meets = (a: Box, b: Box) =>
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height;

  for (const size of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 360, height: 640 },
  ]) {
    // The 3D world sizes itself once, so each size starts from a fresh load.
    await page.setViewportSize(size);
    await page.goto("/e2e/harness.html?path=%2Fvillage");
    await expect(launcher).toBeVisible({ timeout: 30_000 });
    const resting = await box(launcher);
    for (const selector of [".fb-3d-help > summary", ".fb-3d-joystick"]) {
      const fixed = page.locator(selector).first();
      if (await fixed.isVisible())
        expect(
          meets(resting, await box(fixed)),
          `${size.width}x${size.height}: resting Frosty over ${selector}`,
        ).toBe(false);
    }
    await button.click({ timeout: 30_000 });
    await expect(panel).toBeVisible();
    await page.waitForTimeout(600); // the panel's opening animation
    const label = `${size.width}x${size.height}`;

    // Frosty and "Ask Frosty" are one component, fully on screen.
    const frosty = await box(launcher);
    expect(frosty.x, label).toBeGreaterThanOrEqual(0);
    expect(frosty.y, label).toBeGreaterThanOrEqual(0);
    expect(frosty.x + frosty.width, label).toBeLessThanOrEqual(size.width);
    expect(frosty.y + frosty.height, label).toBeLessThanOrEqual(size.height);

    // Never over the panel, nor over a header control.
    expect(meets(frosty, await box(panel)), `${label}: over the panel`).toBe(
      false,
    );
    const controls = page
      .locator(".fb-3d-hud--top")
      .locator("a, button, summary");
    for (let i = 0; i < (await controls.count()); i += 1) {
      const control = await box(controls.nth(i));
      if (control.width < 2) continue;
      const inMenu = await controls
        .nth(i)
        .evaluate(
          (e) => e.tagName !== "SUMMARY" && Boolean(e.closest("details")),
        );
      if (inMenu) continue; // closed menu items still report a box
      expect(meets(frosty, control), `${label}: over a control`).toBe(false);
    }

    // Nor over the floating controls: help (bottom-left), the touch
    // joystick, and the quest and progress panels.
    for (const selector of [
      ".fb-3d-help > summary",
      ".fb-3d-joystick",
      ".fb-quest",
      ".fb-progress",
    ]) {
      const fixed = page.locator(selector).first();
      if (!(await fixed.isVisible())) continue;
      expect(
        meets(frosty, await box(fixed)),
        `${label}: over ${selector}`,
      ).toBe(false);
    }

    // The panel fits the screen: its close control is reachable, and its
    // body scrolls instead of running off the bottom.
    const shape = await box(panel);
    expect(shape.y + shape.height, label).toBeLessThanOrEqual(size.height + 1);
    await expect(
      page.getByRole("button", { name: "Close Inventory" }),
    ).toBeInViewport();
    const scrolls = await panel
      .locator(".fb-surface__body")
      .evaluate((body) => getComputedStyle(body).overflowY);
    expect(["auto", "scroll"], label).toContain(scrolls);

    if (size.width === 1440 || size.width === 390)
      await testInfo.attach(`frosty-${label}`, {
        body: await page.screenshot(),
        contentType: "image/png",
      });

    await page.getByRole("button", { name: "Close Inventory" }).click();
    await expect(panel).toHaveCount(0);
    await page.waitForTimeout(300);
    const restored = await box(launcher);
    expect(
      Math.abs(restored.x - resting.x),
      `${label}: restored x`,
    ).toBeLessThan(3);
    expect(
      Math.abs(restored.y - resting.y),
      `${label}: restored y`,
    ).toBeLessThan(3);
  }
});

test("the bed and wardrobe carry their own markers indoors", async ({
  page,
}) => {
  await mockServices(page);
  await page.goto("/e2e/harness.html?path=%2Fcottage");
  await page.getByRole("button", { name: "Go inside" }).click({
    timeout: 30_000,
  });
  const nap = page.getByRole("button", { name: "Take a nap" });
  // Hidden until approached, and no longer a button along the bottom.
  await expect(nap).toHaveCSS("opacity", "0", { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Go to bed" })).toHaveCount(0);
  await nap.press("Enter");
  const wake = page.getByRole("button", { name: "Wake up" });
  await expect(wake).toHaveCSS("opacity", "1", { timeout: 30_000 });
  await wake.click();
  await expect(nap).toHaveCSS("opacity", "1", { timeout: 30_000 });
  await page.getByRole("button", { name: "Change appearance" }).press("Enter");
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-room-id",
    "profile",
  );
});

test("profile opens straight into the dressing room", async ({ page }) => {
  await mockServices(page);
  await page.goto("/e2e/harness.html?path=%2Fprofile");
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-room-id",
    "profile",
  );
  await expect(page.getByRole("button", { name: "Outfits" })).toBeVisible({
    timeout: 30_000,
  });
});

test("levels show in the dressing room, and the village follows the community", async ({
  page,
}) => {
  await mockServices(page);
  const fulfil = (data: unknown) => (route: Route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data, requestId: "e2e" }),
    });
  await page.route(
    "**/v1/me/level",
    fulfil({
      level: 2,
      title: "Explorer",
      lifetimeSpent: 140,
      nextLevelAt: 300,
    }),
  );
  await page.route("**/v1/community/level", fulfil({ currentStage: 2 }));
  await page.goto("/e2e/harness.html?path=%2Fprofile");
  const card = page.getByRole("region", { name: "Your level" });
  await expect(card).toContainText("Level 2 · Explorer", { timeout: 30_000 });
  await expect(card).toContainText("160 more to level 3");
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-village-stage",
    "2",
  );
});

test("every added village marker opens its feature environment", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await enterVillage(page);
  const world = page.locator(".fb-3d-world");
  for (const [marker, path, environment] of [
    ["inventory-shelf", "/inventory", "room:inventory"],
    ["diary-post", "/diary", "room:diary"],
    ["village-well", "/wishes", "room:wishing-well"],
    ["trophy-stand", "/leaderboard", "room:leaderboard"],
    ["lookout-telescope", "/observatory", "room:observatory"],
    ["notice-board", "/community", "room:community"],
    ["dress-up-snowman", "/profile", "room:profile"],
    ["santas-workshop", "/purchases", "room:treasury"],
    ["santas-sack", "/secret-santa", "village-location:santas-sack"],
    [
      "neighbour-cottage",
      "/visit-cottage",
      "village-location:neighbour-cottage",
    ],
    ["your-cottage", "/cottage", "village-location:your-cottage"],
  ] as const) {
    await page.locator(`[data-location-id="${marker}"]`).dispatchEvent("click");
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(world, marker).toHaveAttribute(
      "data-environment",
      environment,
    );
    await page.getByRole("button", { name: "Back to Village" }).click();
    await expect(world).toHaveAttribute("data-environment", "village");
  }
  expect(pageErrors).toEqual([]);
});

test("menus close on outside press, toggle and Escape, but not inside", async ({
  page,
}) => {
  await enterVillage(page);
  for (const selector of [
    ".fb-3d-inworld-menu",
    ".fb-3d-player-menu",
    ".fb-3d-help",
  ]) {
    const menu = page.locator(selector);
    const toggle = menu.locator("summary");
    await toggle.click();
    await expect(menu).toHaveAttribute("open", "");
    await menu.locator("summary + *").click({ position: { x: 3, y: 3 } });
    await expect(menu, `${selector} inside`).toHaveAttribute("open", "");
    await toggle.click();
    await expect(menu, `${selector} toggle`).not.toHaveAttribute("open");
    await toggle.click();
    await page.keyboard.press("Escape");
    await expect(menu, `${selector} Escape`).not.toHaveAttribute("open");
    await toggle.click();
    // The left edge is clear of every menu, on phones too.
    await page.mouse.click(8, 400);
    await expect(menu, `${selector} outside`).not.toHaveAttribute("open");
  }
});

test("Frosty welcomes a new player once and can restart the tour", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await enterVillage(page, "/", { tour: true });
  const tour = page.getByRole("dialog", { name: "Frosty's village tour" });
  await expect(tour).toContainText("Hello, Winter Student!");
  await tour.getByRole("button", { name: "Show me around" }).click();

  // Walking completes the movement step, once the dialogue steps aside.
  await tour.getByRole("button", { name: "Let me try!" }).click();
  await page.keyboard.down("w");
  await expect(tour).toContainText("Lovely walking!");
  await page.keyboard.up("w");
  for (let step = 0; step < 4; step++)
    await tour.getByRole("button", { name: "Next" }).click();

  // A directions step: compass, highlighted marker, then arrival.
  await expect(tour).toHaveAttribute("data-tour-step", "quests");
  await tour.getByRole("button", { name: "Show me the way" }).click();
  await expect(tour.locator(".fb-frosty-compass__distance")).toContainText("m");
  await expect(page.locator(".fb-3d-hotspot.is-guided")).toHaveAttribute(
    "data-location-id",
    "reindeer-stable",
  );
  await page
    .locator('[data-location-id="reindeer-stable"]')
    .dispatchEvent("click");
  // The card steps aside while inside a place, then celebrates outside.
  await expect(tour).toHaveCount(0);
  await page.getByRole("button", { name: "Back to Village" }).click();
  await expect(tour).toContainText("You found it!");

  await tour.getByRole("button", { name: "Skip tour" }).click();
  await expect(tour).toHaveCount(0);
  await enterVillage(page, "/", { tour: true });
  await expect(page.getByRole("button", { name: "Ask Frosty" })).toBeVisible();
  await expect(tour).toHaveCount(0);

  await page.getByRole("button", { name: "Ask Frosty" }).click();
  await page.getByRole("button", { name: "Restart the tour" }).click();
  await expect(tour).toHaveAttribute("data-tour-step", "move");
  expect(pageErrors).toEqual([]);
});

test("Frosty's chat answers suggestions and gives directions", async ({
  page,
}) => {
  await enterVillage(page);
  const chat = page.getByRole("dialog", { name: "Chat with Frosty" });
  await page.getByRole("button", { name: "Talk to Frosty" }).click();
  await chat.getByRole("button", { name: "Where are the quests?" }).click();
  await expect(chat).toContainText("Visit a place: each has three quests");

  await page.keyboard.press("Escape");
  await expect(chat).toHaveCount(0);
  await page.getByRole("button", { name: "Ask Frosty" }).click();
  await expect(chat).toContainText("Where are the quests?");
  await page.mouse.click(5, 5);
  await expect(chat).toHaveCount(0);

  await page.getByRole("button", { name: "Ask Frosty" }).click();
  await chat.getByRole("button", { name: "What are snowflakes for?" }).click();
  await chat.getByRole("button", { name: "Show me the way" }).click();
  await expect(page.locator(".fb-3d-hotspot.is-guided")).toHaveAttribute(
    "data-location-id",
    "common-tree",
  );
});

test("the village follows the local clock without reloading", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.clock.setFixedTime(new Date(2026, 11, 12, 12, 0));
  await enterVillage(page);
  const world = page.locator(".fb-3d-world");
  await expect(world).toHaveAttribute("data-day-phase", "day");
  await expect(world).toHaveAttribute("data-streetlights", "off");
  await expect(world).toHaveAttribute(
    "data-snowfall",
    /^(light|moderate|heavy)$/,
  );
  const canvas = await page.locator(".fb-3d-world canvas").elementHandle();

  await page.clock.setFixedTime(new Date(2026, 11, 12, 21, 0));
  await expect(world).toHaveAttribute("data-day-phase", "night");
  await expect(world).toHaveAttribute("data-streetlights", "on");
  expect(await canvas!.evaluate((element) => element.isConnected)).toBe(true);
  expect(pageErrors).toEqual([]);
});

test("a press outside the quest list puts it away", async ({ page }) => {
  await mockServices(page);
  await page.goto("/e2e/harness.html?path=%2Fcottage");
  const toggle = page.getByRole("button", { name: /^Cottage quests/ });
  const list = page.locator(".fb-quest__body");
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  if ((await list.count()) === 0) await toggle.click();

  await list.click({ position: { x: 4, y: 4 } });
  await expect(list).toBeVisible();
  // The village, well away from the list and every button.
  await page.locator("canvas").first().dispatchEvent("pointerdown");
  await expect(list).toHaveCount(0);
  await toggle.click();
  await expect(list).toBeVisible();
});

const HUD_SIZES = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "laptop", width: 1024, height: 768 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "phone", width: 390, height: 844 },
  { name: "small phone", width: 360, height: 640 },
];

test("the village HUD never overlaps, clips or hides a menu, at any size", async ({
  page,
}, testInfo) => {
  test.setTimeout(400_000);
  // The 3D world sizes itself once, so each size and page starts from a load.
  for (const size of HUD_SIZES) {
    for (const path of ["/", "/cottage"]) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await enterVillage(page, path);
      const header = page.locator(".fb-3d-hud--top");
      const dock = page.locator(".fb-3d-hud-dock");
      await expect(header).toBeVisible();
      // Start each size with no menu open (the last one left its menu showing).
      await page.keyboard.press("Escape");
      // Quests belong to a place; open them wherever they are offered.
      const quests = page.getByRole("button", { name: /quests/ }).first();
      await page.waitForTimeout(800);
      if (
        (await quests.count()) > 0 &&
        (await page.locator(".fb-quest__body").count()) === 0
      )
        await quests.click();

      const rect = (locator: ReturnType<Page["locator"]>) =>
        locator.evaluate((element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          return { x, y, width, height };
        });
      const meets = (
        a: { x: number; y: number; width: number; height: number },
        b: { x: number; y: number; width: number; height: number },
      ) =>
        a.x < b.x + b.width &&
        b.x < a.x + a.width &&
        a.y < b.y + b.height &&
        b.y < a.y + a.height;

      // Every control in the header, and the dock's panels, stay on screen.
      const controlBoxes: (Awaited<ReturnType<typeof rect>> & {
        name: string;
      })[] = [];
      const controls = header.locator("a, button, summary");
      for (let i = 0; i < (await controls.count()); i += 1) {
        const box = await rect(controls.nth(i));
        if (box.width < 2) continue; // visually hidden labels
        // A menu's own items (closed ones still report a box) are checked by the
        // open-menu test below, not as part of the resting header.
        const inOpenMenu = await controls
          .nth(i)
          .evaluate(
            (e) => e.tagName !== "SUMMARY" && Boolean(e.closest("details")),
          );
        if (inOpenMenu) continue;
        controlBoxes.push({
          ...box,
          name: await controls
            .nth(i)
            .evaluate(
              (e) =>
                `${e.textContent?.slice(0, 24)}|${e.parentElement?.className}|${e.parentElement?.parentElement?.className}`,
            ),
        });
        expect(box.x, size.name).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width, size.name).toBeLessThanOrEqual(
          size.width + 1,
        );
      }
      for (const panel of [".fb-quest", ".fb-progress"]) {
        if ((await page.locator(panel).count()) === 0) continue;
        const box = await rect(page.locator(panel).first());
        expect(box.x, `${size.name} ${panel}`).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width, `${size.name} ${panel}`).toBeLessThanOrEqual(
          size.width + 1,
        );
        for (const control of controlBoxes)
          expect(
            meets(control, box),
            `${size.name} ${path} ${panel} overlaps ${control.name} ${JSON.stringify(control)} ${JSON.stringify(box)}`,
          ).toBe(false);
        // The panel is below the header's controls, never over them.
        if (
          !(await page
            .locator(".fb-quest")
            .first()
            .evaluate((q) => getComputedStyle(q).position === "absolute")) ||
          panel === ".fb-progress"
        ) {
          const headerBox = await rect(header);
          expect(box.y, `${size.name} ${panel}`).toBeGreaterThanOrEqual(
            headerBox.y + headerBox.height - 1,
          );
        }
      }
      await expect(dock).toBeAttached();

      // An open menu is on top of whatever is under it.
      const menu = header.locator("details[data-menu]:visible").first();
      await menu.locator("summary").click();
      const panel = menu.locator("> :not(summary)").first();
      if (await panel.isVisible()) {
        const box = await rect(panel);
        expect(box.x + box.width, size.name).toBeLessThanOrEqual(
          size.width + 1,
        );
        expect(box.x, size.name).toBeGreaterThanOrEqual(-1);
        const topmost = await panel.evaluate((element) => {
          const r = element.getBoundingClientRect();
          const hit = document.elementFromPoint(
            r.x + r.width / 2,
            r.y + Math.min(r.height / 2, 12),
          );
          return Boolean(hit && element.contains(hit));
        });
        expect(topmost, `${size.name}: open menu is on top`).toBe(true);
      }
      if (["desktop", "phone"].includes(size.name))
        await testInfo.attach(
          `hud-${size.name}-${path === "/" ? "village" : "cottage"}`,
          {
            body: await page.screenshot(),
            contentType: "image/png",
          },
        );
    }
  }
});

test("a panel and a popup menu are never open together, and Escape or a press outside closes the panel", async ({
  page,
}) => {
  await mockServices(page);
  await page.goto("/e2e/harness.html?path=%2Fcottage");
  const quests = page.getByRole("button", { name: /^Cottage quests/ });
  const questList = page.locator(".fb-quest__body");
  const menu = page.locator("details[data-menu]:visible").first();
  await expect(quests).toBeVisible({ timeout: 30_000 });
  // Start from a known state: nothing open.
  await page.keyboard.press("Escape");
  await expect(questList).toHaveCount(0);

  await quests.click();
  await expect(questList).toBeVisible();

  // Clicking the open one again toggles it closed.
  await quests.click();
  await expect(questList).toHaveCount(0);

  // A popup menu and a panel never stay open together.
  await quests.click();
  await expect(questList).toBeVisible();
  await menu.locator("summary").click();
  await expect(menu).toHaveJSProperty("open", true);
  await expect(questList).toHaveCount(0);
  await quests.click();
  await expect(questList).toBeVisible();
  await expect(menu).toHaveJSProperty("open", false);

  // Escape closes the open panel; a press outside does too.
  await page.keyboard.press("Escape");
  await expect(questList).toHaveCount(0);
  await quests.click();
  await expect(questList).toBeVisible();
  await page.locator("canvas").first().dispatchEvent("pointerdown");
  await expect(questList).toHaveCount(0);
});

test("admin changes the village stage with a recorded reason", async ({
  page,
}) => {
  await mockServices(page);
  const writes: unknown[] = [];
  const reply = (data: unknown) => ({
    status: 200,
    json: { data, requestId: "e2e", timestamp: new Date().toISOString() },
  });
  await page.route("**/v1/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === "PUT") {
      writes.push({ path, body: route.request().postDataJSON() });
      return route.fulfill(reply({}));
    }
    if (path === "/v1/admin/context")
      return route.fulfill(reply({ roles: ["admin"], modules: [] }));
    if (path === "/v1/admin/game")
      return route.fulfill(
        reply({
          settings: {
            stage: null,
            quests: {},
            rotation: {},
            story: {},
            activities: {},
            events: {},
            announcements: {},
            items: {},
          },
          village: { stage: 1, mode: "automatic", automaticStage: 1 },
          quests: [],
          story: [],
          activities: [],
          events: [],
          items: [],
          history: [],
        }),
      );
    return route.fulfill(reply({ items: [] }));
  });
  await page.goto("/e2e/harness.html?path=%2Fadmin");
  await page
    .getByRole("button", { name: "Open the moderation ledger" })
    .click();
  const ops = page.getByRole("region", { name: "Game operations" });
  await ops.getByLabel("Stage", { exact: false }).first().selectOption("3");
  await ops.getByRole("button", { name: "Apply to all players" }).click();
  await expect(ops.getByText("Write a reason")).toBeVisible();
  expect(writes).toHaveLength(0);
  await ops.getByLabel("Reason for change (recorded)").fill("Festive night");
  await ops.getByRole("button", { name: "Apply to all players" }).click();
  await expect(ops.getByText("Saved.")).toBeVisible();
  expect(writes).toEqual([
    {
      path: "/v1/admin/game/stage/village",
      body: { value: { stage: 3 }, reason: "Festive night" },
    },
  ]);
  await page.screenshot({ path: "test-results/admin-ops.png" });
  await ops.getByRole("button", { name: "Preview 4" }).click();
  await expect(page.getByText("Preview only · Stage 4")).toBeVisible();
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-village-stage",
    "4",
  );
  expect(writes).toHaveLength(1);
  await page.getByRole("button", { name: /Back to Admin/ }).click();
  await expect(page.getByText("Preview only")).toHaveCount(0);
});

for (const role of ["player", "admin"] as const)
  test(`stage controls and preview for a ${role}`, async ({ page }, info) => {
    await mockServices(page);
    const writes: string[] = [];
    const reply = (data: unknown) => ({
      status: 200,
      json: { data, requestId: "e2e", timestamp: new Date().toISOString() },
    });
    page.on("request", (request) => {
      if (request.method() !== "GET" && request.url().includes("/v1/admin/"))
        writes.push(request.url());
    });
    await page.route("**/v1/community/level", (route) =>
      route.fulfill(
        reply({
          currentStage: 2,
          communityLevel: 15,
          nextStageAt: 20,
          milestones: [0, 10, 20, 30].map((thresholdPoints) => ({
            thresholdPoints,
          })),
        }),
      ),
    );
    if (role === "admin")
      await page.route("**/v1/admin/context", (route) =>
        route.fulfill(reply({ roles: ["admin"], modules: [] })),
      );
    await page.goto(
      "/e2e/harness.html?path=%2F%3FpreviewStage%3D4%26stage%3D4",
    );
    const hud = page.getByRole("region", { name: "Village progression" });
    const world = page.locator(".fb-3d-world");
    await expect(page.getByRole("group", { name: "Village" })).toHaveCount(0);
    if (role === "player") {
      await expect(hud).toContainText("Awakening", { timeout: 60_000 });
      await expect(hud.getByRole("progressbar")).toHaveAttribute(
        "aria-valuenow",
        "50",
      );
      await expect(world).toHaveAttribute("data-village-stage", "2");
      await expect(page.getByText("Preview only")).toHaveCount(0);
      await page.screenshot({
        path: `test-results/progress-hud-${info.project.name}.png`,
      });
    } else {
      await expect(world).toHaveAttribute("data-village-stage", "4", {
        timeout: 60_000,
      });
      await expect(page.getByText("Preview only · Stage 4")).toBeVisible();
    }
    expect(writes).toEqual([]);
  });

test("the trophy and the Hall of Fame are separate views", async ({
  page,
}, info) => {
  await mockServices(page);
  await page.route("**/v1/achievements/me", (route) =>
    route.fulfill({
      status: 200,
      json: {
        data: {
          achievements: [
            {
              achievement: {
                id: "ach_first_spark",
                title: "First Winter Spark",
                description: "Complete your first free village activity.",
                badgeIcon: "sparkles",
              },
              unlocked: true,
              unlockedAt: "2026-12-05T10:00:00Z",
              progress: 1,
              target: 1,
            },
            {
              achievement: {
                id: "ach_hearth_keeper",
                title: "Hearth Keeper",
                description: "Reach player level 2.",
                badgeIcon: "lantern",
              },
              unlocked: false,
              unlockedAt: null,
              progress: 1,
              target: 2,
            },
          ],
        },
        requestId: "e2e",
        timestamp: new Date().toISOString(),
      },
    }),
  );
  await page.goto("/e2e/harness.html?path=%2Fleaderboard");
  const showcase = page.getByRole("dialog", { name: "Trophy showcase" });
  const board = page.getByRole("dialog", { name: "Hall of Fame" });

  await page
    .getByRole("button", { name: "Inspect Trophy" })
    .click({ timeout: 60_000 });
  await expect(showcase).toContainText("First Winter Spark");
  await expect(showcase).toContainText("5 December 2026");
  await expect(board).toHaveCount(0);
  await page.waitForTimeout(1_200);
  await page.screenshot({
    path: `test-results/trophy-${info.project.name}.png`,
  });
  await showcase.getByRole("button", { name: /Hearth Keeper/ }).click();
  await expect(showcase).toContainText("Not yet earned");
  await showcase.getByRole("button", { name: "Close trophy showcase" }).click();
  await expect(showcase).toHaveCount(0);

  await page
    .getByRole("button", { name: "Inspect Hall of Fame", exact: true })
    .click();
  await expect(board).toContainText("Fair play standings", {
    ignoreCase: true,
  });
  await expect(showcase).toHaveCount(0);
});

test("purchase history lists receipts and verifies a confirmed one", async ({
  page,
}, testInfo) => {
  await mockServices(page);
  await page.goto("/e2e/harness.html?path=%2Fpurchases");
  await page
    .getByRole("button", { name: "Open your receipts" })
    .click({ timeout: 30_000 });
  await expect(
    page.getByRole("heading", { name: "Purchase History" }).first(),
  ).toBeVisible();
  await expect(page.getByText("Pending", { exact: true })).toBeVisible();
  await page.screenshot({
    path: `docs/screenshots/purchase-history-list-${testInfo.project.name}.png`,
  });
  await page.getByText("Purchase receipt").first().click();
  const link = page.getByRole("link", { name: /0xaaaa/ });
  await expect(link).toHaveAttribute(
    "href",
    `https://amoy.polygonscan.com/tx/${hex("a")}`,
  );
  await page.getByRole("button", { name: "Verify on chain" }).click();
  await expect(page.getByText("Verified.")).toBeVisible();
  // Long hashes must wrap, not push the page sideways.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `docs/screenshots/purchase-history-${testInfo.project.name}.png`,
  });
});

/**
 * The administrator's Chain page, driven against a pretend MetaMask. Nothing
 * here touches a network or a real wallet: the page talks to an injected
 * EIP-1193 object that answers from memory.
 */
const POL = (n: number) => `0x${(BigInt(n) * 10n ** 18n).toString(16)}`;
const WALLET = hex("a", 40);
const CONTRACT = hex("c", 40);

async function installFakeMetaMask(
  page: Page,
  options: { chainId: number; balanceHex: string; reject?: boolean },
) {
  await page.addInitScript(
    ({ chainId, balanceHex, wallet, reject }) => {
      const state = {
        chainId,
        connected: false,
        sent: [] as unknown[],
        listeners: new Map<string, Array<(...args: unknown[]) => void>>(),
      };
      const hexChain = () => `0x${state.chainId.toString(16)}`;
      const emit = (event: string, ...args: unknown[]) =>
        state.listeners.get(event)?.forEach((fn) => fn(...args));
      const block = {
        number: "0x10",
        hash: `0x${"b".repeat(64)}`,
        parentHash: `0x${"d".repeat(64)}`,
        timestamp: "0x6600",
        baseFeePerGas: "0x3b9aca00",
        gasLimit: "0x1c9c380",
        gasUsed: "0x0",
        miner: `0x${"0".repeat(40)}`,
        transactions: [],
        nonce: "0x0000000000000000",
        difficulty: "0x0",
        extraData: "0x",
        logsBloom: `0x${"0".repeat(512)}`,
        receiptsRoot: `0x${"0".repeat(64)}`,
        sha3Uncles: `0x${"0".repeat(64)}`,
        size: "0x1",
        stateRoot: `0x${"0".repeat(64)}`,
        totalDifficulty: "0x0",
        transactionsRoot: `0x${"0".repeat(64)}`,
        uncles: [],
      };
      (window as unknown as Record<string, unknown>).__metamask = state;
      (window as unknown as Record<string, unknown>).ethereum = {
        isMetaMask: true,
        on(event: string, fn: (...args: unknown[]) => void) {
          state.listeners.set(event, [
            ...(state.listeners.get(event) ?? []),
            fn,
          ]);
        },
        removeListener(event: string, fn: (...args: unknown[]) => void) {
          state.listeners.set(
            event,
            (state.listeners.get(event) ?? []).filter((f) => f !== fn),
          );
        },
        async request({
          method,
          params,
        }: {
          method: string;
          params?: unknown[];
        }) {
          switch (method) {
            case "eth_requestAccounts":
              if (reject)
                throw Object.assign(new Error("User rejected the request."), {
                  code: 4001,
                });
              state.connected = true;
              return [wallet];
            case "eth_accounts":
              return state.connected ? [wallet] : [];
            case "eth_chainId":
              return hexChain();
            case "net_version":
              return String(state.chainId);
            case "eth_getBalance":
              return balanceHex;
            case "wallet_switchEthereumChain":
              state.chainId = 80002;
              emit("chainChanged", hexChain());
              return null;
            case "eth_blockNumber":
              return "0x10";
            case "eth_getBlockByNumber":
              return block;
            case "eth_gasPrice":
              return "0x77359400";
            case "eth_maxPriorityFeePerGas":
              return "0x3b9aca00";
            case "eth_estimateGas":
              return "0x4e2f4";
            case "eth_getTransactionCount":
              return "0x1";
            case "eth_call":
              return `0x${"0".repeat(63)}1`;
            case "eth_getTransactionReceipt":
              return {
                transactionHash: params?.[0],
                transactionIndex: "0x0",
                blockHash: block.hash,
                blockNumber: "0x10",
                from: wallet,
                to: `0x${"c".repeat(40)}`,
                cumulativeGasUsed: "0x4e2f4",
                gasUsed: "0x4e2f4",
                effectiveGasPrice: "0x77359400",
                contractAddress: null,
                logs: [],
                logsBloom: block.logsBloom,
                status: "0x1",
                type: "0x2",
              };
            case "eth_sendTransaction":
              state.sent.push(params?.[0]);
              return `0x${"9".repeat(64)}`;
            default:
              throw Object.assign(new Error(`Unsupported: ${method}`), {
                code: -32601,
              });
          }
        },
      };
    },
    { ...options, wallet: WALLET },
  );
}

const pendingReceipts = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    receiptId: hex(index.toString(16).padStart(1, "0")),
    kind: "purchase" as const,
    itemId: "warm_lantern",
    itemName: `Warm Lantern ${index + 1}`,
    snowflakes: 40,
    at: 1797242400 + index,
    playerReference: hex("2"),
    itemReference: hex("3"),
    parentId: null,
    schemaVersion: 1,
    createdAt: "2026-12-14T09:59:00.000Z",
    blocked: null,
  }));

async function mockChainApi(
  page: Page,
  pendingTotal: number,
  options: { deployed?: boolean; expectedAdmin?: string | null } = {},
) {
  const { deployed = true, expectedAdmin = WALLET } = options;
  const submitted: unknown[] = [];
  const reply = (data: unknown) => ({
    status: 200,
    json: { data, requestId: "e2e", timestamp: new Date().toISOString() },
  });
  await page.route("**/v1/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/v1/admin/context")
      return route.fulfill(reply({ roles: ["admin"], modules: [] }));
    if (path === "/v1/admin/chain" && route.request().method() === "GET")
      return route.fulfill(
        reply({
          enabled: true,
          chainId: 80002,
          rpcConfigured: true,
          publisher: {
            address: hex("e", 40),
            enabled: true,
            state: "running",
            isSubmitter: true,
            lastRunAt: null,
            lastPublishedAt: null,
            lastError: null,
            inFlight: null,
          },
          confirmationsRequired: 5,
          maxPerTransaction: 10,
          expectedAdmin,
          contractSource: deployed ? "environment" : null,
          contractAddress: deployed ? CONTRACT : null,
          contractUrl: deployed
            ? `https://amoy.polygonscan.com/address/${CONTRACT}`
            : null,
          deployment: null,
          paused: false,
          pending: pendingReceipts(Math.min(pendingTotal, 25)),
          pendingTotal,
          transactions: [],
          counts: { queued: pendingTotal },
        }),
      );
    if (path === "/v1/admin/chain/transactions") {
      submitted.push(route.request().postDataJSON());
      return route.fulfill(
        reply({ transactionHash: `0x${"9".repeat(64)}`, status: "confirming" }),
      );
    }
    return route.fulfill({
      status: 404,
      json: { error: { code: "NOT_FOUND" }, requestId: "e2e" },
    });
  });
  return submitted;
}

test("chain page: connect MetaMask, switch network, review and publish at most ten", async ({
  page,
}, testInfo) => {
  await mockServices(page);
  await installFakeMetaMask(page, { chainId: 1, balanceHex: POL(90) });
  const submitted = await mockChainApi(page, 13);
  await page.goto("/e2e/harness.html?path=%2Fadmin%2Fchain");
  await page
    .getByRole("button", { name: "Open the treasury ledger" })
    .click({ timeout: 30_000 });

  await expect(page.getByRole("heading", { name: "1 · Wallet" })).toBeVisible({
    timeout: 30_000,
  });

  // Not connected yet: nothing is asked of MetaMask until the click.
  expect(await page.evaluate(() => window.__metamask.connected)).toBe(false);
  await page.getByRole("button", { name: "Connect MetaMask" }).click();
  await expect(page.getByText(WALLET)).toBeVisible();

  // Wrong network: say so, and refuse to go further until the switch.
  await expect(page.getByRole("alert")).toContainText("works only on");
  await page.getByRole("button", { name: "Switch to Polygon Amoy" }).click();
  await expect(page.getByText("Polygon Amoy (80002)")).toBeVisible();
  await expect(page.getByTestId("chain-balance")).toHaveText("90 POL");

  // Account 2 publishes automatically; the page says who it is.
  await expect(
    page.getByRole("heading", { name: "Automatic publisher" }),
  ).toBeVisible();
  await expect(page.getByText(hex("e", 40))).toBeVisible();

  // Thirteen are waiting; ten is the most one transaction can carry.
  const boxes = page.getByRole("checkbox");
  await expect(boxes).toHaveCount(13);
  for (let index = 0; index < 13; index += 1) {
    const box = boxes.nth(index);
    if (await box.isEnabled()) await box.check();
  }
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(10);
  await page.getByRole("button", { name: /^Review 10 receipts/ }).click();
  const review = page.getByLabel("Publishing review");
  await expect(review).toBeVisible();
  await expect(review).toContainText("recordPurchases");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `docs/screenshots/chain-publish-review-${testInfo.project.name}.png`,
  });

  // Nothing is sent until the explicit click; then MetaMask gets one transaction.
  expect(await page.evaluate(() => window.__metamask.sent.length)).toBe(0);
  await review.getByRole("button", { name: "Sign in MetaMask" }).click();
  await expect
    .poll(() => page.evaluate(() => window.__metamask.sent.length))
    .toBe(1);
  await expect.poll(() => submitted.length).toBe(1);
  expect(submitted[0]).toEqual({ transactionHash: `0x${"9".repeat(64)}` });
  await page.screenshot({
    path: `docs/screenshots/chain-published-${testInfo.project.name}.png`,
  });
});

test("chain page: rejecting MetaMask and low POL are explained, not hidden", async ({
  page,
}) => {
  await mockServices(page);
  await installFakeMetaMask(page, {
    chainId: 80002,
    balanceHex: "0x0",
    reject: true,
  });
  await mockChainApi(page, 1);
  await page.goto("/e2e/harness.html?path=%2Fadmin%2Fchain");
  await page
    .getByRole("button", { name: "Open the treasury ledger" })
    .click({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "1 · Wallet" })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Connect MetaMask" }).click();
  await expect(page.getByRole("alert")).toContainText(/reject|declin|cancel/i);
  // Still disconnected, and no key or phrase was ever requested.
  expect(await page.evaluate(() => window.__metamask.connected)).toBe(false);
  await expect(
    page.getByText(/you sign\s+nothing by connecting/),
  ).toBeVisible();
});

test("chain page: deployment is pinned to the expected administrator", async ({
  page,
}, testInfo) => {
  await mockServices(page);
  await installFakeMetaMask(page, { chainId: 80002, balanceHex: POL(90) });
  // The server expects a different administrator than the connected wallet.
  await mockChainApi(page, 0, { deployed: false, expectedAdmin: hex("b", 40) });
  await page.goto("/e2e/harness.html?path=%2Fadmin%2Fchain");
  await page
    .getByRole("button", { name: "Open the treasury ledger" })
    .click({ timeout: 30_000 });
  await page.getByRole("button", { name: "Connect MetaMask" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "blocked" }),
  ).toContainText("only the administrator");
  await expect(
    page.getByRole("button", { name: "Review deployment" }),
  ).toBeDisabled();
  await page.screenshot({
    path: `docs/screenshots/chain-deploy-blocked-${testInfo.project.name}.png`,
  });
});

test("chain page: deployment review shows account 1 as admin and account 2 as submitter", async ({
  page,
}) => {
  await mockServices(page);
  await installFakeMetaMask(page, { chainId: 80002, balanceHex: POL(90) });
  const sent = await mockChainApi(page, 0, { deployed: false });
  void sent;
  await page.goto("/e2e/harness.html?path=%2Fadmin%2Fchain");
  await page
    .getByRole("button", { name: "Open the treasury ledger" })
    .click({ timeout: 30_000 });
  await page.getByRole("button", { name: "Connect MetaMask" }).click();
  await page.getByRole("button", { name: "Review deployment" }).click();
  const review = page.getByLabel("Deployment review");
  await expect(review).toContainText(WALLET);
  await expect(review).toContainText(hex("e", 40));
  await expect(review).toContainText("submitter role only");
  // Nothing was sent: reviewing never signs.
  expect(await page.evaluate(() => window.__metamask.sent.length)).toBe(0);
});
