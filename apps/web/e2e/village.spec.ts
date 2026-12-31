import {
  expect,
  test,
  type CDPSession,
  type Locator,
  type Page,
  type Route,
} from "@playwright/test";
import { COTTAGE_MANIFEST, DEFAULT_APPEARANCE } from "@frostbound/contracts";
import { WHATS_NEW } from "../src/features/frosty/whatsNew.js";

const response = (data: unknown) => ({ data, requestId: "e2e" });

interface MockOptions {
  apiFailure?: boolean;
  ownedItems?: { itemId: string; quantity: number }[];
  /** Behave as a first login, so Frosty's welcome tour appears. */
  tour?: boolean;
  /** Behave as a player who has not yet read Frosty's latest note. */
  news?: boolean;
  /** Behave as a player not yet told about the village's current stage. */
  stageNews?: boolean;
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
  {
    apiFailure = false,
    ownedItems = [],
    tour = false,
    news = false,
    stageNews = false,
  }: MockOptions = {},
) {
  if (!stageNews) {
    // Already told, so the village level-up pop-up stays out of the way.
    await page.addInitScript(() =>
      localStorage.setItem("frostbound.village.stage.seen.v1.student_e2e", "4"),
    );
  }
  if (!tour) {
    // A returning player: the welcome tour stays out of the way.
    await page.addInitScript(() =>
      localStorage.setItem("frostbound.frosty.v1.student_e2e", "completed"),
    );
  }
  if (!news) {
    // Already read, so Frosty's greeting stays out of the way too.
    await page.addInitScript(
      (version) =>
        localStorage.setItem("frostbound.frosty.news.v1.student_e2e", version),
      WHATS_NEW.version,
    );
  }
  let santaJoined = false;
  const santaMessages: Record<string, unknown>[] = [];
  const missingAuthHeaders: string[] = [];
  await page.route("**/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    // Secret Santa, kept in this closure so it behaves like a real pair.
    if (path.startsWith("/v1/secret-santa/")) {
      const partner = { displayName: "Ivy Frost", avatarId: "avatar_02" };
      const state = () => ({
        santa: {
          status: santaJoined ? "paired" : "open",
          registrationOpen: true,
          partner: santaJoined ? partner : null,
          pairedAt: santaJoined ? "2026-12-20T10:00:00.000Z" : null,
        },
      });
      const method = route.request().method();
      if (path === "/v1/secret-santa/me") {
        await route.fulfill({ json: response(state()) });
        return;
      }
      if (path === "/v1/secret-santa/join") {
        santaJoined = true;
        await route.fulfill({ json: response(state()) });
        return;
      }
      if (path === "/v1/secret-santa/messages" && method === "GET") {
        await route.fulfill({
          json: response({
            messages: santaMessages,
            cursor: santaMessages.length ? String(santaMessages.length) : null,
          }),
        });
        return;
      }
      if (path === "/v1/secret-santa/messages" && method === "POST") {
        const body = route.request().postDataJSON() as { content: string };
        const first = santaMessages.length === 0;
        const message = {
          id: `m${santaMessages.length + 1}`,
          mine: true,
          sender: { displayName: "Winter Student", avatarId: "avatar_01" },
          content: body.content,
          createdAt: new Date(
            Date.UTC(2026, 11, 20, 10, santaMessages.length),
          ).toISOString(),
          removed: false,
        };
        santaMessages.push(message);
        await route.fulfill({
          status: 201,
          json: response({ message, first }),
        });
        return;
      }
    }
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
            postOffice: true,
            secretSanta: true,
            kitchen: true,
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

/**
 * Phones are played sideways: upright they show the rotate overlay. In the
 * touch-phone project an upright phone size is therefore used turned, so the
 * same layout assertions still run there (the desktop project keeps testing
 * the upright, narrow widths with a mouse).
 */
function phoneSized<T extends { width: number; height: number }>(size: T): T {
  const touchPhone = test.info().project.name.startsWith("mobile");
  return touchPhone && size.width < 600 && size.height > size.width
    ? { ...size, width: size.height, height: size.width }
    : size;
}

async function enterVillage(
  page: Page,
  path = "/",
  { tour = false, news = false, stageNews = false } = {},
) {
  const missingAuthHeaders = await mockServices(page, {
    tour,
    news,
    stageNews,
  });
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
    // Every implemented place is open from Level 1.
    await expect(page.locator(`[data-location-id="${hotspot}"]`)).toBeEnabled();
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
    await page.setViewportSize(phoneSized(size));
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
  // The camera keeps easing after the drag (slowly on a busy machine), so the
  // marker never counts as "stable"; it is still on screen, so click it.
  await page
    .getByRole("button", { name: "Browse the shop", exact: true })
    .first()
    .click({ force: true });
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

test("a new Level 1 player can open every implemented place and shop by direct URL", async ({
  page,
}) => {
  test.setTimeout(900_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const paths = [
    "/shops/market-stall",
    "/shops/candy-shop",
    "/shops/ornament-shop",
    "/shops/lights-shop",
    "/shops/tree-lot",
    "/tree",
    "/activities",
    "/reindeer-stable",
    "/inventory",
    "/post-office",
    "/secret-santa",
    "/kitchen",
    "/visit-cottage",
    "/cottage",
    "/diary",
    "/wishes",
    "/leaderboard",
    "/observatory",
    "/community",
    "/profile",
    "/purchases",
  ];
  await mockServices(page);
  for (const path of paths) {
    await page.goto(`/e2e/harness.html?path=${encodeURIComponent(path)}`);
    await expect(
      page.getByRole("heading", { name: "Winter Village" }),
      path,
    ).toBeVisible({ timeout: 60_000 });
    const world = page.locator(".fb-3d-world");
    await expect(world, path).toBeAttached();
    await expect(page.getByText("Coming soon"), path).toHaveCount(0);
    await expect(page.getByText("not open yet"), path).toHaveCount(0);
  }
  expect(pageErrors).toEqual([]);
});

test("a level-locked shop item says what level it needs and cannot be bought early", async ({
  page,
}, testInfo) => {
  await mockServices(page);
  await page.route("**/v1/item-catalogue", (route) =>
    route.fulfill({
      status: 200,
      json: response({
        items: [
          {
            id: "candy_cane_arch",
            name: "Candy Cane Arch",
            description: "A grand striped arch to walk beneath.",
            category: "lighting",
            assetId: "item_candy_cane_arch",
            compatibleAnchorIds: ["cottage_garden"],
            available: true,
            acquisition: "market",
            snowflakePrice: 250,
            requiredLevel: 5,
          },
        ],
      }),
    }),
  );
  await page.goto(
    `/e2e/harness.html?path=${encodeURIComponent("/shops/lights-shop")}`,
  );
  await page
    .getByRole("button", { name: "Browse the shop" })
    .first()
    .click({ timeout: 60_000 });
  const buy = page.getByRole("button", { name: "Reach level 5" });
  await expect(buy).toBeVisible({ timeout: 60_000 });
  await expect(buy).toBeDisabled();
  await expect(page.getByText("🔒 Level 5").first()).toBeVisible();
  if (process.env.SHOP_SHOT)
    await page.screenshot({
      path: `${process.env.SHOP_SHOT}-${testInfo.project.name}.png`,
    });
});

test("a player can give Snowflakes to the village after a confirmation, and sees the donor board", async ({
  page,
}) => {
  await mockServices(page);
  let gift: { quantity: number } | null = null;
  await page.route("**/v1/tree/donors", (route) =>
    route.fulfill({
      status: 200,
      json: response({
        donors: [
          { rank: 1, displayNameOrAlias: "Bo", total: 200, isYou: false },
        ],
        you: { total: 0, rank: null },
        villageTotal: 200,
      }),
    }),
  );
  await page.route("**/v1/tree/contributions", async (route) => {
    gift = route.request().postDataJSON() as { quantity: number };
    await route.fulfill({
      status: 201,
      json: response({
        contributionId: "tree_e2e",
        playerId: "player_e2e",
        resource: "snowflakes",
        quantity: gift.quantity,
        deduplicated: false,
        treeState: {
          eligiblePlayers: 1,
          communityLevel: 1,
          averageLevel: 1,
          nextStageAt: 6,
          totalContributionsCount: 1,
          currentStage: 1,
          visualStateId: "seedling",
          milestones: [],
          nextMilestone: null,
        },
        balances: [{ resource: "snowflakes", quantity: 27 }],
        unlockedAchievements: [],
      }),
    });
  });
  await page.goto(`/e2e/harness.html?path=${encodeURIComponent("/tree")}`);
  await page
    .getByRole("button", { name: "Visit the tree's offerings" })
    .click({ timeout: 60_000 });
  await expect(page.getByText("Top donors")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("1. Bo")).toBeVisible();
  // 50 is more than the 37 Snowflakes held, so that button is off.
  await expect(
    page.getByRole("button", { name: "50", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "10", exact: true }).click();
  await page.getByRole("button", { name: "Give to the village" }).click();
  // Nothing is spent until the player confirms.
  expect(gift).toBeNull();
  await expect(page.getByText("They will not come back.")).toBeVisible();
  await page.getByRole("button", { name: "Yes, give 10" }).click();
  await expect(
    page.getByText("Thank you! You gave 10 Snowflakes"),
  ).toBeVisible();
  expect(gift).toMatchObject({ quantity: 10 });
});

/* ---- The hot chocolate mini-game --------------------------------------- */

async function openCocoa(page: Page) {
  await enterVillage(page, "/kitchen");
  await page
    .getByRole("button", { name: "Make hot chocolate" })
    .click({ timeout: 60_000 });
  await expect(page.getByTestId("cocoa-stage")).toHaveText("Choose", {
    timeout: 60_000,
  });
}

async function shot(page: Page, name: string) {
  const dir = process.env.COCOA_SHOTS;
  if (!dir) return;
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${dir}/cocoa-${name}.png` });
}

const RECIPES = [
  ["Classic Hot Chocolate", "classic"],
  ["Marshmallow Cocoa", "marshmallow"],
  ["Peppermint Hot Chocolate", "peppermint"],
  ["Cinnamon Cocoa", "cinnamon"],
  ["Extra Chocolate Special", "extra"],
] as const;

test("the cocoa mini-game is three simple steps and every old control is gone", async ({
  page,
}, info) => {
  test.setTimeout(400_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openCocoa(page);
  await expect(page.getByTestId("cocoa-say")).toContainText("Mrs. Claus");
  await expect(page.locator(".fb-pastime > header")).toContainText(
    "Just for fun · no rewards",
  );
  const steps = page
    .getByRole("list", { name: "Progress" })
    .getByRole("listitem");
  await expect(steps).toHaveText(["Choose", "Make", "Serve"]);
  await expect(steps.first()).toHaveAttribute("aria-current", "step");
  await shot(page, `${info.project.name}-1-choose`);

  // Five recipes and one optional topping.
  const recipes = page
    .getByRole("group", { name: "Recipes" })
    .getByRole("button");
  await expect(recipes).toHaveCount(5);
  for (const [name] of RECIPES) {
    const card = page.getByRole("button", { name: new RegExp(name) });
    await card.click();
    await expect(card).toHaveAttribute("aria-pressed", "true");
  }
  const toppings = page
    .getByRole("group", { name: "Topping" })
    .getByRole("button");
  await expect(toppings).toHaveText([
    "No topping",
    "Marshmallows",
    "Whipped cream",
    "Cinnamon",
    "Candy cane",
  ]);
  await page.getByRole("button", { name: "Candy cane" }).click();
  await expect(
    page.getByRole("button", { name: "Candy cane" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Marshmallows" }),
  ).toHaveAttribute("aria-pressed", "false");

  // None of the old machinery is anywhere on screen.
  for (const gone of [
    page.getByRole("slider"),
    page.getByRole("meter"),
    page.getByRole("application"),
    page.getByText(/scald|scorch|overheat|temperature|score|spill|stove heat/i),
  ])
    await expect(gone).toHaveCount(0);

  // Quit part-way and come back to a fresh start.
  await page.getByRole("button", { name: "Let’s make it!" }).click();
  await expect(
    page.getByRole("button", { name: "Pour the milk" }),
  ).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
  await page.getByRole("button", { name: "Exit activity" }).click();
  await expect(page.locator(".fb-pastime")).toHaveCount(0);
  await page.getByRole("button", { name: "Make hot chocolate" }).click();
  await expect(page.getByTestId("cocoa-stage")).toHaveText("Choose");
  expect(errors).toEqual([]);
});

for (const [name, id] of RECIPES)
  test(`make ${name} in a few taps, then make another and leave`, async ({
    page,
  }, info) => {
    test.setTimeout(300_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const touch = info.project.name.startsWith("mobile");
    const press = (button: Locator) => (touch ? button.tap() : button.click());
    const tag = `${info.project.name}-${id}`;
    await openCocoa(page);

    // Choose.
    await press(page.getByRole("button", { name: new RegExp(name) }));
    if (id === "extra")
      await press(page.getByRole("button", { name: "Whipped cream" }));
    await shot(page, `${tag}-1-choose`);
    await press(page.getByRole("button", { name: "Let’s make it!" }));

    // Make: pour, add, (it heats by itself), stir.
    await expect(page.getByTestId("cocoa-stage")).toHaveText("Make");
    await press(page.getByRole("button", { name: "Pour the milk" }));
    await expect(page.getByTestId("cocoa-say")).toContainText("Glug");
    await shot(page, `${tag}-2-milk`);
    await press(page.getByRole("button", { name: "Add the chocolate" }));
    await expect(page.getByText("Warming up…")).toBeVisible({
      timeout: 60_000,
    });
    await shot(page, `${tag}-3-heating`);
    // Heating needs no help: the stir prompt simply appears.
    const stir = page.getByRole("button", { name: "Stir!" });
    await expect(stir).toBeVisible({ timeout: 60_000 });
    await press(stir);
    await shot(page, `${tag}-4-stirring`);

    // Serve: pour, topping, finished drink and a kind word.
    const pour = page.getByRole("button", { name: "Pour into the mug" });
    await expect(pour).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("cocoa-stage")).toHaveText("Serve");
    await press(pour);
    await expect(page.getByTestId("cocoa-done")).toContainText(
      `Your ${name} is ready!`,
      { timeout: 60_000 },
    );
    await expect(page.getByTestId("cocoa-say")).toContainText("Mrs. Claus");
    await expect(page.getByTestId("cocoa-say")).not.toContainText("Pour it");
    await shot(page, `${tag}-5-done`);

    // Another go keeps the recipe; leaving returns to the village.
    await press(page.getByRole("button", { name: "Make another" }));
    await expect(page.getByTestId("cocoa-stage")).toHaveText("Choose");
    await expect(
      page.getByRole("button", { name: new RegExp(name) }),
    ).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Exit activity" }).click();
    await expect(page.locator(".fb-pastime")).toHaveCount(0);
    await expect(page.locator(".fb-3d-world")).toBeAttached();
    expect(errors).toEqual([]);
  });

test("the cocoa mini-game can be played from the keyboard alone, and pausing holds it still", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openCocoa(page);
  await page.getByRole("button", { name: "Let’s make it!" }).click();
  await page.getByRole("button", { name: "Pour the milk" }).focus();
  await page
    .getByRole("button", { name: "Pour the milk" })
    .evaluate((el) => el.blur());
  await page.keyboard.press("Space");
  await expect(page.getByTestId("cocoa-say")).toContainText("Glug");
  await expect(
    page.getByRole("button", { name: "Add the chocolate" }),
  ).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  await page
    .getByRole("button", { name: "Resume" })
    .evaluate((el) => el.blur());
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("cocoa-say")).not.toContainText("In it goes");
  await page.getByRole("button", { name: "Resume" }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("cocoa-say")).toContainText("In it goes");
});

test("Secret Santa is open from Level 1 with no coming-soon gate", async ({
  page,
}) => {
  await enterVillage(page, "/secret-santa");
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-focused-location-id",
    "santas-sack",
  );
  const panel = await openSurface(
    page,
    "Open the Secret Santa satchel",
    "Secret Santa",
  );
  await expect(panel).not.toContainText("Coming soon");
  await expectNothingBelowViewport(page);
});

test("Secret Santa pairs the player and carries a private conversation", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await enterVillage(page, "/secret-santa");
  const panel = await openSurface(
    page,
    "Open the Secret Santa satchel",
    "Secret Santa",
  );
  await panel.getByRole("button", { name: "Join Secret Santa" }).click();
  await expect(
    panel.getByRole("heading", { name: "Ivy Frost", exact: true }),
  ).toBeVisible();
  await expect(panel.getByText("Your Secret Santa partner")).toBeVisible();
  await expect(panel.getByText("No messages yet")).toBeVisible();

  // Frosty introduces the partner once; the greeting buttons start a message.
  if (process.env.SANTA_SHOTS)
    await page.screenshot({
      path: `${process.env.SANTA_SHOTS}/santa-${test.info().project.name}-intro.png`,
    });
  await panel.getByRole("button", { name: "Lovely" }).click();
  await panel
    .getByRole("button", { name: /Merry Christmas! I'm so glad/ })
    .click();
  const send = panel.getByRole("button", { name: "Send with love" });
  await send.scrollIntoViewIfNeeded();
  await expect(send).toBeEnabled();
  await send.click();
  await expect(panel.getByText("A Christmas card is on its way")).toBeVisible();
  const sent = panel.locator(".fb-ss-msg--mine");
  await expect(sent).toHaveCount(1);
  await expect(sent).toContainText("Merry Christmas! I'm so glad");
  if (process.env.SANTA_SHOTS) {
    const name = test.info().project.name;
    await page.screenshot({
      path: `${process.env.SANTA_SHOTS}/santa-${name}-composer.png`,
    });
    await panel
      .locator(".fb-surface__body")
      .evaluate((element) => void (element.scrollTop = 0));
    await page.screenshot({
      path: `${process.env.SANTA_SHOTS}/santa-${name}-top.png`,
    });
  }

  // The message is text: markup typed by a player is not rendered.
  await panel.getByLabel(/Your message to/).fill("<b>bold</b> hello");
  await send.click();
  await expect(panel.locator(".fb-ss-msg--mine")).toHaveCount(2);
  await expect(panel.locator(".fb-ss-msg--mine b")).toHaveCount(0);

  // Nothing spills sideways, and the sending controls stay inside the view.
  const spill = await panel.evaluate((element) => {
    const body = element.querySelector(".fb-surface__body") ?? element;
    const limit = body.getBoundingClientRect().right + 1;
    const left = body.getBoundingClientRect().left - 1;
    return [...element.querySelectorAll(".fb-ss *")]
      .filter((node) => !node.closest(".fb-ss-atmosphere"))
      .filter((node) => {
        const box = node.getBoundingClientRect();
        return box.width > 0 && (box.right > limit || box.left < left);
      })
      .map((node) => (node as HTMLElement).className || node.tagName);
  });
  expect(spill).toEqual([]);
  const viewport = page.viewportSize()!;
  const box = (await send.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
});

test("every place is open in the Village Guide and on the map, and the guide closes an open panel", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await enterVillage(page);

  // Nothing is closed: no "coming soon", no disabled entry, no closed marker.
  await page.getByText("Village guide").click();
  await expect(page.locator(".fb-3d-feature-nav")).not.toContainText(
    "coming soon",
  );
  await expect(page.locator(".fb-3d-feature-nav button[disabled]")).toHaveCount(
    0,
  );
  expect(
    await page.locator(".fb-3d-feature-nav button").count(),
  ).toBeGreaterThanOrEqual(21);
  await expect(page.locator(".fb-3d-hotspot[disabled]")).toHaveCount(0);
  await expect(page.locator(".fb-3d-hotspot.is-closed")).toHaveCount(0);
  await page.keyboard.press("Escape");

  // The guide closes whatever panel is open and then shows itself.
  await page
    .getByRole("button", { name: /^Inventory/ })
    .first()
    .click({ timeout: 30_000 });
  const panel = page.getByRole("dialog", { name: "Inventory" });
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(700); // the opening animation
  await page.getByText("Village guide").click();
  await expect(page.locator(".fb-3d-feature-nav")).toBeVisible();
  await expect(panel).toHaveCount(0);
  await expect(page.locator(".fb-3d-feature-nav")).toBeVisible();
});

test("the Reindeer Stable: Frosty's introduction is accurate, nothing overlaps the shared header, and the guide works mid-activity", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await enterVillage(page, "/reindeer-stable");
  await page
    .getByRole("button", { name: "Care for the reindeer" })
    .click({ timeout: 60_000 });

  // Frosty explains it, from the stable's own jobs, and says there are no rewards.
  const intro = page.getByRole("dialog", {
    name: "Frosty explains the Reindeer Stable",
  });
  await expect(intro).toBeVisible({ timeout: 30_000 });
  for (const job of ["Feed", "Brush", "Pet", "Dress up", "Muck out"])
    await expect(intro).toContainText(job);
  await expect(intro).toContainText("No rewards");
  await expect(intro).toContainText("nothing earns Snowflakes");
  await expect(page.locator(".fb-pastime > header")).toContainText(
    "Just for fun · no rewards",
  );

  // The activity bar and the card sit clear of the shared header and of each other.
  const overlaps = () =>
    page.evaluate(() => {
      const box = (el: Element) => el.getBoundingClientRect();
      const header = [
        ...document.querySelectorAll(
          ".fb-3d-hud--top button, .fb-3d-hud--top summary, .fb-3d-hud--top .fb-banner, .fb-3d-hud--top .fb-progress",
        ),
      ].filter(
        (el) =>
          box(el).width > 0 &&
          // A closed menu's items report a box but are not on screen.
          (el.tagName === "SUMMARY" || !el.closest("details:not([open])")),
      );
      const mine = [
        ".fb-pastime > header",
        ".fb-stable-intro, .fb-stable-intro__again",
      ].map((selector) => document.querySelector(selector)!);
      const hit = (a: DOMRect, b: DOMRect) =>
        a.left < b.right - 1 &&
        a.right > b.left + 1 &&
        a.top < b.bottom - 1 &&
        a.bottom > b.top + 1;
      const bad: string[] = [];
      for (const m of mine)
        for (const h of header)
          if (hit(box(m), box(h)))
            bad.push(`${m.className} over ${h.className || h.tagName}`);
      if (hit(box(mine[0]!), box(mine[1]!))) bad.push("bar over intro");
      return bad;
    });
  expect(await overlaps()).toEqual([]);

  // Dismiss: it stays dismissed, and "How it works" brings it back.
  await intro.getByRole("button", { name: "Got it" }).click();
  await expect(intro).toHaveCount(0);
  expect(await overlaps()).toEqual([]);
  await page.getByRole("button", { name: "How it works" }).click();
  await expect(intro).toBeVisible();
  await intro.getByRole("button", { name: "Got it" }).click();

  // The Village Guide still works with the activity running, and ends it.
  await expect(
    page.getByRole("button", { name: "Exit activity" }),
  ).toBeVisible();
  await page.getByText("Village guide").click();
  await expect(page.locator(".fb-3d-feature-nav")).toBeVisible();
  await expect(page.getByRole("button", { name: "Exit activity" })).toHaveCount(
    0,
  );
  expect(pageErrors).toEqual([]);
});

test("the Wishing Well is personal-only, set in the storybook type, and points to the Community", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await enterVillage(page, "/wishes");
  const well = await openSurface(
    page,
    "Make a wish at the well",
    "Wishing Well",
  );
  await expect(well.getByText("Your wishes", { exact: true })).toBeVisible({
    timeout: 30_000,
  });

  // Other residents' public wishes are read in the Community, never here.
  await expect(well.getByText("Public wishes", { exact: true })).toHaveCount(0);
  await expect(well).not.toContainText("Snow for every rooftop");
  await expect(well.locator(".fb-wishes__pointer")).toContainText("Community");

  // The Winter Village title-page type, on a readable size, with no overflow.
  const title = well.locator(".fb-page-title");
  expect(await title.evaluate((e) => getComputedStyle(e).fontFamily)).toContain(
    "Georgia",
  );
  expect(await title.evaluate((e) => getComputedStyle(e).textTransform)).toBe(
    "uppercase",
  );
  // No content pokes out of the panel's sides.
  expect(
    await well.evaluate((panel) => {
      const box = panel.getBoundingClientRect();
      return [...panel.querySelectorAll(".fb-wishes *")].filter((child) => {
        const r = child.getBoundingClientRect();
        return (
          r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1)
        );
      }).length;
    }),
  ).toBe(0);
  for (const button of await well.getByRole("button").all()) {
    const size = await button.boundingBox();
    if (size) expect(size.height).toBeGreaterThanOrEqual(24);
  }

  // The pointer takes you to the place where public wishes are read.
  await well.getByRole("button", { name: "Community", exact: true }).click();
  await openSurface(page, "Read the village notice board", "Community wishes");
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
    expectText: "Community blockchain activity",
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
  ].map((s) => phoneSized(s))) {
    // The 3D world sizes itself once, so each size starts from a fresh load.
    await page.setViewportSize(phoneSized(size));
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

test("the Inventory panel is compact, fits its contents, scrolls inside, and lists owned items only", async ({
  page,
}) => {
  test.setTimeout(300_000);
  type Box = { width: number; height: number; bottom: number };
  const sizes = [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ];
  const heights: Record<string, number[]> = {};
  for (const owned of [0, 1, 14]) {
    const ownedItems = Array.from({ length: owned }, (_, i) => ({
      itemId: `e2e-item-${i}`,
      quantity: 1,
    }));
    for (const size of sizes) {
      await page.setViewportSize(phoneSized(size));
      await mockServices(page, { ownedItems });
      await page.goto("/e2e/harness.html?path=%2Fvillage");
      await page
        .getByRole("button", { name: /^Inventory/ })
        .first()
        .click({ timeout: 30_000 });
      const panel = page.getByRole("dialog", { name: "Inventory" });
      await expect(panel).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(700); // the opening animation
      const label = `${owned} items at ${size.width}x${size.height}`;

      // Owned items only: never the shop catalogue.
      await expect(panel).not.toContainText("Item catalogue");
      if (owned === 0)
        await expect(panel).toContainText("inventory is empty", {
          timeout: 30_000,
        });
      else
        await expect(panel.locator(".fb-item-card")).toHaveCount(owned, {
          timeout: 30_000,
        });

      const box = await panel.evaluate((element): Box => {
        const r = element.getBoundingClientRect();
        return { width: r.width, height: r.height, bottom: r.bottom };
      });
      // Always inside the window, with the close button reachable.
      expect(box.bottom, label).toBeLessThanOrEqual(size.height + 1);
      await expect(
        page.getByRole("button", { name: "Close Inventory" }),
      ).toBeInViewport();
      (heights[`${size.width}`] ??= []).push(box.height);

      if (size.width === 1440) {
        // About 18% narrower than the 44rem (704px) panels, and never past
        // 82% of the room they had.
        expect(box.width, label).toBeLessThanOrEqual(580);
        expect(box.height, label).toBeLessThanOrEqual(0.82 * size.height);
      }
      if (owned === 14) {
        // Past its maximum height the list scrolls inside the panel.
        const body = panel.locator(".fb-surface__body");
        const scrolls = await body.evaluate(
          (e) => e.scrollHeight > e.clientHeight + 1,
        );
        expect(scrolls, `${label}: body scrolls`).toBe(true);
      }
      await page.getByRole("button", { name: "Close Inventory" }).click();
      await expect(panel).toHaveCount(0);
    }
  }
  // One or two items leave no empty parchment: the panel is shorter than it
  // is with many.
  for (const width of ["1440", "390"]) {
    const [none, one, many] = heights[width]!;
    expect(one, `${width}: one item is shorter than many`).toBeLessThan(many!);
    expect(none, `${width}: empty is not taller than one`).toBeLessThanOrEqual(
      one! + 12,
    );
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
  // Eleven full 3D scene loads in a row; software rendering in CI takes
  // about six seconds each, so the default budget is not enough.
  test.slow();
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
    await expect(page.locator(`[data-location-id="${marker}"]`)).toBeEnabled();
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

test("Frosty greets a returning player once per update, with a mail button", async ({
  page,
}) => {
  await enterVillage(page, "/", { news: true });
  const greeting = page.getByRole("dialog", { name: "Frosty says hello!" });
  await expect(greeting).toBeVisible();
  await expect(greeting).toContainText("Hello, Winter Student!");
  await expect(greeting).toContainText(WHATS_NEW.title);
  const mail = page.getByRole("button", { name: /Letter from Frosty/ });
  await expect(mail).toBeVisible();
  await expect(mail).toHaveAccessibleName(/unread/);
  await greeting.getByRole("button", { name: "Thank you, Frosty!" }).click();
  await expect(greeting).toBeHidden();
  await expect(mail).not.toHaveAccessibleName(/unread/);
  // Read once: it is remembered, so the next visit stays quiet.
  await expect
    .poll(() =>
      page.evaluate(() =>
        localStorage.getItem("frostbound.frosty.news.v1.student_e2e"),
      ),
    )
    .toBe(WHATS_NEW.version);
});

test("a village level-up pops up once, with a picture of what opened", async ({
  page,
}, testInfo) => {
  await mockServices(page, { stageNews: true });
  // Registered after the shared mocks, so that it is the one that answers.
  await page.route("**/v1/community/level", (route) =>
    route.fulfill({
      status: 200,
      json: response({ currentStage: 2, communityLevel: 3200 }),
    }),
  );
  await page.goto(`/e2e/harness.html?path=${encodeURIComponent("/")}`);
  const popup = page.getByRole("dialog", {
    name: "The village reached Awakening!",
  });
  await expect(popup).toBeVisible();
  await expect(popup).toContainText("Candy Shop");
  await expect(popup).toContainText("Reindeer Stable");
  // It must fit the screen whole, with its button reachable.
  const box = (await popup.boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height + 1);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width + 1);
  if (process.env.STAGE_SHOT)
    await page.screenshot({
      path: `${process.env.STAGE_SHOT}-${testInfo.project.name}.png`,
    });
  await popup.getByRole("button", { name: "Let's explore!" }).click();
  await expect(popup).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(() =>
        localStorage.getItem("frostbound.village.stage.seen.v1.student_e2e"),
      ),
    )
    .toBe("2");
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
  // Walking speed follows the frame rate, which is slow in software GL.
  await expect(tour).toContainText("Lovely walking!", { timeout: 30_000 });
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

test("every village shader compiles without WebGL errors", async ({ page }) => {
  const shaderErrors: string[] = [];
  page.on("console", (message) => {
    if (/Shader Error|ERROR: \d+:\d+:/.test(message.text()))
      shaderErrors.push(message.text().slice(0, 400));
  });
  await enterVillage(page);
  await expect(page.locator(".fb-3d-world canvas")).toBeAttached();
  // Programs compile on first use, so give the first frames time to draw.
  await page.waitForTimeout(4000);
  expect(shaderErrors).toEqual([]);
});

test("an open panel is keyboard-scrollable and Escape returns focus to its button", async ({
  page,
}) => {
  await mockServices(page, {
    ownedItems: [{ itemId: "e2e-ornament", quantity: 2 }],
  });
  await page.goto("/e2e/harness.html?path=%2Fvillage");
  const button = page.getByRole("button", { name: "Inventory: 2" });
  const panel = page.getByRole("dialog", { name: "Inventory" });
  // A name on a bare div is not exposed reliably; both HUD containers need a
  // role for their aria-label to count.
  await expect(
    page.getByRole("group", { name: "Village exploration controls" }),
  ).toBeAttached({ timeout: 30_000 });
  await expect(
    page.getByRole("group", { name: "Your village account" }),
  ).toBeAttached();
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(panel).toBeVisible({ timeout: 30_000 });
  // The scrolling body is a focusable region, so the keyboard can scroll it.
  const body = panel.locator(".fb-surface__body");
  await expect(body).toHaveAttribute("tabindex", "0");
  await expect(
    panel.getByRole("region", { name: "Panel content" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^Inventory: / }),
  ).toBeFocused();
});

test("Frosty's chat answers suggestions and gives directions", async ({
  page,
}) => {
  await enterVillage(page);
  const chat = page.getByRole("dialog", { name: "Chat with Frosty" });
  // The camera holds one fixed, close framing, so Frosty (south-east of the
  // spawn point) is off screen at first and his name tag stays hidden. Walk
  // towards him until it appears.
  const talk = page.getByRole("button", { name: "Talk to Frosty" });
  await page.getByLabel("Village exploration controls").focus();
  for (let step = 0; step < 12 && !(await talk.isVisible()); step += 1) {
    await page.keyboard.down("s");
    await page.waitForTimeout(300);
    await page.keyboard.up("s");
  }
  await talk.click();
  await chat.getByRole("button", { name: "Where are the quests?" }).click();
  await expect(chat).toContainText("Visit a place: each has six quests");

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
  await expect(world).toHaveAttribute("data-day-phase", "day", {
    timeout: 60_000,
  });
  await expect(world).toHaveAttribute("data-streetlights", "off");
  await expect(world).toHaveAttribute(
    "data-snowfall",
    /^(light|moderate|heavy)$/,
  );
  const canvas = await page.locator(".fb-3d-world canvas").elementHandle();

  await page.clock.setFixedTime(new Date(2026, 11, 12, 21, 0));
  await expect(world).toHaveAttribute("data-day-phase", "night", {
    timeout: 60_000,
  });
  await expect(world).toHaveAttribute("data-streetlights", "on", {
    timeout: 60_000,
  });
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
  for (const size of HUD_SIZES.map((s) => phoneSized(s))) {
    for (const path of ["/", "/cottage"]) {
      await page.setViewportSize(
        phoneSized({ width: size.width, height: size.height }),
      );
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
            (e) =>
              Boolean(e.closest(".fb-progress")) ||
              (e.tagName !== "SUMMARY" && Boolean(e.closest("details"))),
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
          panel === ".fb-quest" &&
          !(await page
            .locator(".fb-quest")
            .first()
            .evaluate((q) => getComputedStyle(q).position === "absolute"))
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
  await page.getByRole("button", { name: "Open the admin workspace" }).click();
  await page
    .getByRole("navigation", { name: "Admin navigation" })
    .getByRole("link", { name: "Village" })
    .click();
  const ops = page.getByRole("region", { name: "Game operations" });
  await ops.getByRole("combobox", { name: "Stage" }).selectOption("3");
  await ops.getByRole("button", { name: "Apply to all players" }).click();
  await expect(ops.getByText("Write a reason")).toBeVisible();
  expect(writes).toHaveLength(0);
  await ops.getByLabel("Reason for change (recorded)").fill("Festive night");
  await ops.getByRole("button", { name: "Apply to all players" }).click();
  await ops.getByRole("button", { name: /Yes, apply stage 3/ }).click();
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

/** Mocks the admin API for the workspace tests and records every write. */
async function mockAdminApi(page: Page, roles: string[]) {
  const writes: Array<{ method: string; path: string; body: unknown }> = [];
  const reply = (data: unknown) => ({
    status: 200,
    json: { data, requestId: "e2e", timestamp: new Date().toISOString() },
  });
  const game = {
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
    village: {
      stage: 2,
      mode: "automatic",
      automaticStage: 2,
      communityLevel: 7,
      nextStageAt: 10,
      thresholds: [1, 4, 8, 12],
    },
    quests: [
      {
        locality: "market",
        quests: [
          {
            id: "market_one",
            title: "Fetch the ribbons",
            objective: "Bring ribbons",
            difficulty: "easy",
            reward: 5,
            enabled: true,
          },
          {
            id: "market_two",
            title: "Count the lanterns",
            objective: "Count them",
            difficulty: "hard",
            reward: 9,
            enabled: true,
          },
        ],
      },
    ],
    story: [
      {
        id: "chapter_one",
        title: "The first light",
        description: "Light the square",
        enabled: true,
        requiredActivityIds: ["skating"],
      },
    ],
    activities: [{ id: "skating", name: "Skating", enabled: true }],
    items: [
      {
        id: "scarf",
        name: "Red Scarf",
        category: "wardrobe",
        price: 12,
        enabled: true,
      },
      {
        id: "star",
        name: "Gold Star",
        category: "tree",
        price: 30,
        enabled: true,
      },
    ],
    history: [
      {
        id: "h1",
        at: "2026-12-16T10:00:00.000Z",
        actorId: "admin_1",
        section: "stage",
        target: "village",
        previous: null,
        next: { stage: 2 },
        reason: "Festive night",
      },
    ],
  };
  await page.route("**/v1/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (method !== "GET") {
      writes.push({
        method,
        path,
        body: route.request().postDataJSON(),
      });
      return route.fulfill(reply({}));
    }
    if (path === "/v1/admin/context")
      return route.fulfill(reply({ roles, modules: [] }));
    if (path === "/v1/admin/game") {
      if (!roles.includes("admin"))
        return route.fulfill({
          status: 403,
          json: { error: { code: "ADMIN_ROLE_REQUIRED", message: "no" } },
        });
      return route.fulfill(reply(game));
    }
    if (path === "/v1/admin/moderation/reports")
      return route.fulfill(
        reply({
          items: [
            {
              report: {
                id: "report_1",
                targetType: "wish",
                targetId: "wish_1",
                reporterPlayerId: "p_reporter",
                reason: "spam",
                details: "Looks like spam",
                status: "open",
                createdAt: "2026-12-11T00:00:00.000Z",
              },
              content: {
                id: "wish_1",
                content: "Buy cheap snowflakes",
                visibility: "public",
                author: "p_author",
                createdAt: "2026-12-11T00:00:00.000Z",
              },
              hidden: false,
            },
          ],
        }),
      );
    if (path === "/v1/admin/audit")
      return route.fulfill(
        reply({
          items: [
            {
              id: "audit_1",
              actorId: "mod_1",
              action: "moderation_hide",
              target: "wish:wish_0",
              reason: "Reviewed earlier",
              timestamp: "2026-12-10T00:00:00.000Z",
            },
          ],
        }),
      );
    return route.fulfill(reply({ items: [] }));
  });
  return writes;
}

async function openAdmin(page: Page, path: string) {
  await page.goto(`/e2e/harness.html?path=${encodeURIComponent(path)}`);
  await page
    .getByRole("button", { name: "Open the admin workspace" })
    .click({ timeout: 60_000 });
  return page.getByRole("navigation", { name: "Admin navigation" });
}

test("the admin workspace gives each area its own page, reachable by link and by direct URL", async ({
  page,
}) => {
  await mockServices(page);
  await mockAdminApi(page, ["admin"]);
  const nav = await openAdmin(page, "/admin");
  await expect(nav.getByRole("link")).toHaveText([
    "Overview",
    "Village",
    "Gameplay",
    "Events",
    "Shops",
    /Moderation/,
    "Chain",
  ]);
  await expect(page.getByText("Recent admin activity")).toBeVisible();
  await expect(page.getByText("Stage 2", { exact: true })).toBeVisible();
  await expect(page.getByText("Awakening").first()).toBeVisible();
  await expect(page.getByText("1 report waiting for review")).toHaveCount(0);

  const pages: Array<[string, string, string[], string[]]> = [
    [
      "Village",
      "Village progression",
      ["Stage previews"],
      ["Daily rotation", "Shop catalogue"],
    ],
    [
      "Gameplay",
      "Daily rotation",
      ["Storyline"],
      ["Stage previews", "Announcements"],
    ],
    [
      "Events",
      "Announcements",
      [],
      ["Daily rotation", "Community events and activities"],
    ],
    [
      "Shops",
      "Shop catalogue",
      [],
      ["Announcements", "Public content reports"],
    ],
    [
      "Moderation",
      "Public content reports",
      ["Recent audit events", "Change history"],
      ["Shop catalogue"],
    ],
  ];
  for (const [label, heading, also, never] of pages) {
    await nav.getByRole("link", { name: new RegExp(label) }).click();
    await expect(
      nav.getByRole("link", { name: new RegExp(label) }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      page.getByRole("heading", { name: heading, exact: false }).first(),
    ).toBeVisible();
    for (const text of also)
      await expect(
        page.getByRole("heading", { name: text, exact: false }).first(),
      ).toBeVisible();
    for (const text of never)
      await expect(
        page.getByRole("heading", { name: text, exact: false }),
      ).toHaveCount(0);
  }

  // A direct URL lands on the same page.
  await page.goto(
    `/e2e/harness.html?path=${encodeURIComponent("/admin/shops")}`,
  );
  await page.getByRole("button", { name: "Open the admin workspace" }).click();
  await expect(
    page.getByRole("heading", { name: "Shop catalogue" }),
  ).toBeVisible();
});

test("admin settings save with a reason, show unsaved changes and cancel, and ask before global actions", async ({
  page,
}) => {
  await mockServices(page);
  const writes = await mockAdminApi(page, ["admin"]);
  const nav = await openAdmin(page, "/admin/gameplay");
  const ops = page.getByRole("region", { name: "Game operations" });
  await expect(ops).toBeVisible({ timeout: 30_000 });

  // Quest rotation: unsaved state, cancel, then save with a reason.
  const count = ops.getByLabel("Per day");
  await count.fill("2");
  await expect(ops.getByText("Unsaved changes").first()).toBeVisible();
  await ops.getByRole("button", { name: "Cancel" }).first().click();
  await expect(count).toHaveValue("6");
  await count.fill("2");
  await ops.getByRole("button", { name: "Save rotation" }).click();
  await expect(
    ops.getByText("Write a reason for the change first."),
  ).toBeVisible();
  expect(writes).toHaveLength(0);
  await ops.getByLabel("Reason for change (recorded)").fill("Quieter days");
  await ops.getByRole("button", { name: "Save rotation" }).click();
  await expect(ops.getByText("Saved.")).toBeVisible();
  expect(writes).toEqual([
    {
      method: "PUT",
      path: "/v1/admin/game/rotation/market",
      body: { value: { enabled: true, count: 2 }, reason: "Quieter days" },
    },
  ]);

  // Quest search narrows the list; a storyline mission saves.
  await ops.getByLabel("Find a quest").fill("lantern");
  await expect(
    ops.locator("summary", { hasText: "Count the lanterns" }),
  ).toBeVisible();
  await expect(
    ops.locator("summary", { hasText: "Fetch the ribbons" }),
  ).toHaveCount(0);
  await ops.getByLabel("Find a quest").fill("");
  await ops.getByText("The first light").click();
  await ops.getByRole("button", { name: "Save mission" }).first().click();
  await expect(ops.getByText("Saved.")).toBeVisible();
  expect(writes.at(-1)?.path).toBe("/v1/admin/game/story/chapter_one");

  // Events: no on/off controls remain; announcements can be published.
  await nav.getByRole("link", { name: "Events" }).click();
  await expect(
    ops.getByRole("heading", { name: "Announcements" }),
  ).toBeVisible();
  await expect(ops.getByText("lantern walk")).toHaveCount(0);
  await expect(ops.getByText("Skating")).toHaveCount(0);
  await expect(
    ops.getByRole("button", { name: /^(Enable|Disable)/ }),
  ).toHaveCount(0);
  await expect(ops.getByRole("checkbox")).toHaveCount(0);
  await ops.getByLabel("Reason for change (recorded)").fill("Winter notice");
  await ops.getByLabel("Title").fill("Skate night");
  await ops.getByLabel("Message").fill("Tonight at seven");
  await ops.getByRole("button", { name: "Publish announcement" }).click();
  await expect(ops.getByText("Saved.")).toBeVisible();
  expect(writes.at(-1)).toMatchObject({
    method: "PUT",
    body: {
      value: { enabled: true, title: "Skate night", body: "Tonight at seven" },
      reason: "Winter notice",
    },
  });

  // Shops: search, then a price.
  await nav.getByRole("link", { name: "Shops" }).click();
  await ops.getByLabel("Find an item").fill("scarf");
  await expect(ops.getByText("wardrobe (1)")).toBeVisible();
  await expect(ops.getByText("tree (1)")).toHaveCount(0);
  await ops.getByLabel("Reason for change (recorded)").fill("Sale");
  await ops.getByRole("spinbutton", { name: /Red Scarf/ }).fill("9");
  await ops.getByRole("button", { name: "Save price" }).click();
  await expect(ops.getByText("Saved.")).toBeVisible();
  expect(writes.at(-1)).toMatchObject({
    path: "/v1/admin/game/items/scarf",
    body: { value: { price: 9 }, reason: "Sale" },
  });

  // Village: applying a stage to every player asks first; cancelling writes nothing.
  await nav.getByRole("link", { name: "Village" }).click();
  const before = writes.length;
  await ops.getByLabel("Reason for change (recorded)").fill("Festive night");
  await ops.getByRole("combobox", { name: "Stage" }).selectOption("3");
  await ops.getByRole("button", { name: "Apply to all players" }).click();
  const ask = ops.getByRole("alertdialog");
  await expect(ask).toContainText("every player");
  await ask.getByRole("button", { name: "Cancel" }).click();
  expect(writes).toHaveLength(before);
  await ops.getByRole("button", { name: "Apply to all players" }).click();
  await ask.getByRole("button", { name: /Yes, apply stage 3/ }).click();
  await expect(ops.getByText("Saved.")).toBeVisible();
  expect(writes.at(-1)).toEqual({
    method: "PUT",
    path: "/v1/admin/game/stage/village",
    body: { value: { stage: 3 }, reason: "Festive night" },
  });
});

const ADMIN_SIZES = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 820, height: 1100 },
  { name: "phone", width: 390, height: 844 },
] as const;

test("the admin workspace keeps a stable header and sidebar, scrolls its content alone and never overflows", async ({
  page,
}, info) => {
  test.setTimeout(600_000);
  await mockServices(page);
  await mockAdminApi(page, ["admin"]);
  for (const size of ADMIN_SIZES.map((s) => phoneSized({ ...s }))) {
    await page.setViewportSize(
      phoneSized({ width: size.width, height: size.height }),
    );
    const nav = await openAdmin(page, "/admin");
    for (const label of [
      "Overview",
      "Village",
      "Gameplay",
      "Events",
      "Shops",
      "Moderation",
    ]) {
      const tag = `${size.name} ${label}`;
      await nav.getByRole("link", { name: new RegExp(label) }).click();
      await expect(
        page.getByRole("heading", { name: label, level: 2 }).first(),
        tag,
      ).toBeVisible();
      if (label !== "Overview" && label !== "Moderation")
        await expect(
          page.getByRole("region", { name: "Game operations" }),
          tag,
        ).toBeVisible({ timeout: 30_000 });
      const m = await page.evaluate(() => {
        const rect = (selector: string) =>
          document.querySelector(selector)?.getBoundingClientRect();
        const surface = document.querySelector(".fb-surface__body")!;
        const body = document.querySelector(".fb-admin-body")!;
        const navEl = document.querySelector(".fb-admin-nav")!;
        const before = navEl.getBoundingClientRect().top;
        body.scrollTop = 99999;
        const after = navEl.getBoundingClientRect().top;
        const scrolled = body.scrollTop > 0;
        body.scrollTop = 0;
        const close = rect(".fb-surface__close")!;
        const header = rect(".fb-surface__header")!;
        const admin = rect(".fb-admin")!;
        const navRect = navEl.getBoundingClientRect();
        const cards = [...document.querySelectorAll(".fb-admin-body *")]
          .filter((el) => el.getBoundingClientRect().width > 0)
          .filter(
            (el) =>
              el.getBoundingClientRect().right >
              body.getBoundingClientRect().right + 1,
          ).length;
        return {
          headerBottom: header.bottom,
          adminTop: admin.top,
          closeInView:
            close.top >= 0 &&
            close.bottom <= window.innerHeight &&
            close.right <= window.innerWidth,
          surfaceScrolls: surface.scrollHeight - surface.clientHeight,
          surfaceWide: surface.scrollWidth - surface.clientWidth,
          bodyWide: body.scrollWidth - body.clientWidth,
          navMoved: Math.abs(after - before),
          navInside: navRect.bottom <= window.innerHeight + 1,
          clipped: cards,
          scrolled,
          pageWide: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      expect(m.adminTop, `${tag}: header overlaps`).toBeGreaterThanOrEqual(
        m.headerBottom - 1,
      );
      expect(m.closeInView, `${tag}: close button`).toBe(true);
      expect(
        m.surfaceScrolls,
        `${tag}: whole modal scrolls`,
      ).toBeLessThanOrEqual(1);
      expect(
        m.surfaceWide,
        `${tag}: modal overflows sideways`,
      ).toBeLessThanOrEqual(1);
      expect(
        m.bodyWide,
        `${tag}: content overflows sideways`,
      ).toBeLessThanOrEqual(1);
      if (size.name === "phone" && label === "Overview")
        expect(m.scrolled, `${tag}: content should scroll inside`).toBe(true);
      expect(m.navMoved, `${tag}: sidebar moved on scroll`).toBe(0);
      expect(m.navInside, `${tag}: sidebar off screen`).toBe(true);
      expect(m.clipped, `${tag}: clipped elements`).toBe(0);
      expect(m.pageWide, `${tag}: page overflows`).toBeLessThanOrEqual(1);
      if (label === "Overview" || label === "Shops")
        await page.screenshot({
          path: `${process.env.ADMIN_SHOTS ?? "test-results"}/admin-${size.name}-${label}-${info.project.name}.png`,
        });
    }
    await page.getByRole("button", { name: /^Close/ }).click();
  }
});

test("moderation keeps its reports and history, and a moderator sees no administrator pages", async ({
  page,
}) => {
  await mockServices(page);
  const writes = await mockAdminApi(page, ["moderator"]);
  const nav = await openAdmin(page, "/admin/moderation");
  await expect(nav.getByRole("link")).toHaveText(["Overview", /Moderation/]);
  await expect(page.getByText("Buy cheap snowflakes")).toBeVisible();
  await expect(page.getByText("moderation_hide")).toBeVisible();
  await page.getByLabel("Find a report").fill("nothing like this");
  await expect(page.getByText("No reports match.")).toBeVisible();
  await page.getByLabel("Find a report").fill("snowflakes");
  await page.getByRole("button", { name: "Hide content" }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toEqual({
    method: "POST",
    path: "/v1/admin/moderation/reports/report_1",
    body: { action: "hide", reason: "Hidden after moderator review" },
  });

  // A direct URL to an administrator page is refused for a moderator.
  await page.goto(
    `/e2e/harness.html?path=${encodeURIComponent("/admin/village")}`,
  );
  await page.getByRole("button", { name: "Open the admin workspace" }).click();
  await expect(page.getByRole("alert")).toContainText("for administrators");
  await expect(
    page.getByRole("region", { name: "Game operations" }),
  ).toHaveCount(0);
});

test("an administrator runs Secret Santa: registration, pairing, counts and moderation", async ({
  page,
}) => {
  await mockServices(page);
  await mockAdminApi(page, ["admin"]);
  const reply = (data: unknown) => ({
    status: 200,
    json: { data, requestId: "e2e", timestamp: new Date().toISOString() },
  });
  const calls: { path: string; body: unknown }[] = [];
  const santa = {
    status: "none" as "none" | "open" | "closed",
    participants: 0,
    pairs: 0,
    messages: 6,
    reportOpen: true,
  };
  const overview = () => ({
    status: santa.status,
    eventId: santa.status === "none" ? null : "event_1",
    participants: santa.participants,
    pairs: santa.pairs,
    pairedParticipants: santa.pairs * 2,
    unpaired: santa.participants - santa.pairs * 2,
    messages: santa.messages,
    openReports: santa.reportOpen ? 1 : 0,
  });
  // Registered after the general admin mock, so it answers these routes.
  await page.route("**/v1/admin/secret-santa/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET")
      calls.push({ path, body: request.postDataJSON() });
    if (path.endsWith("/overview"))
      return route.fulfill(reply({ overview: overview() }));
    if (path.endsWith("/registration")) {
      const open = request.postDataJSON().open as boolean;
      santa.status = open ? "open" : "closed";
      if (open) santa.participants = 5; // five players join while it is open
      return route.fulfill(reply({ overview: overview() }));
    }
    if (path.endsWith("/pair")) {
      const waiting = santa.participants - santa.pairs * 2;
      const created = Math.floor(waiting / 2);
      santa.pairs += created;
      return route.fulfill(reply({ created, overview: overview() }));
    }
    if (path.endsWith("/reports"))
      return route.fulfill(
        reply({
          items: santa.reportOpen
            ? [
                {
                  id: "ssreport_1",
                  messageId: "ssmsg_1",
                  reason: "harassment",
                  details: "Felt unkind",
                  status: "open",
                  createdAt: "2026-12-20T10:00:00.000Z",
                  content: "A reported message body",
                  removed: false,
                },
              ]
            : [],
        }),
      );
    santa.reportOpen = false;
    return route.fulfill(reply({}));
  });

  const nav = await openAdmin(page, "/admin/events");
  await expect(nav).toBeVisible();
  const counts = page.getByRole("region", { name: "Secret Santa" });
  const stat = (label: string) => counts.locator(`dt:text-is("${label}") + dd`);
  await expect(stat("Registration")).toHaveText("Not opened yet");
  await expect(stat("Participants")).toHaveText("0");
  await expect(
    counts.getByRole("button", { name: "Start pairing" }),
  ).toBeDisabled();

  // Open registration (asks first), and the five players show up.
  await counts.getByRole("button", { name: "Open registration" }).click();
  await counts.getByRole("button", { name: "Yes, open registration" }).click();
  await expect(stat("Registration")).toHaveText("Open");
  await expect(stat("Participants")).toHaveText("5");
  // Pairing waits until registration is closed.
  await expect(
    counts.getByRole("button", { name: "Start pairing" }),
  ).toBeDisabled();

  await counts.getByRole("button", { name: "Close registration" }).click();
  await counts.getByRole("button", { name: "Yes, close registration" }).click();
  await expect(stat("Registration")).toHaveText("Closed");

  // Pair five people: two pairs and one waiting.
  await counts.getByRole("button", { name: "Start pairing" }).click();
  await counts.getByRole("button", { name: "Yes, pair them" }).click();
  await expect(counts.getByRole("status")).toHaveText("Made 2 new pairs.");
  await expect(stat("Pairs")).toHaveText("2");
  await expect(stat("Paired participants")).toHaveText("4 of 5");
  await expect(stat("Waiting, unpaired")).toHaveText("1");
  await expect(stat("Open reports")).toHaveText("1");
  // The overview carries counts only: no message text.
  await expect(page.getByText("A reported message body")).toHaveCount(0);

  // Pairing again creates nothing.
  await counts.getByRole("button", { name: "Start pairing" }).click();
  await counts.getByRole("button", { name: "Yes, pair them" }).click();
  await expect(counts.getByRole("status")).toContainText("Nobody new to pair");
  await expect(stat("Pairs")).toHaveText("2");

  if (process.env.SANTA_SHOTS)
    await counts.screenshot({
      path: `${process.env.SANTA_SHOTS}/admin-${test.info().project.name}-controls.png`,
    });
  expect(calls.map((call) => call.path)).toEqual([
    "/v1/admin/secret-santa/registration",
    "/v1/admin/secret-santa/registration",
    "/v1/admin/secret-santa/pair",
    "/v1/admin/secret-santa/pair",
  ]);
  expect(calls[0]!.body).toMatchObject({ open: true });
  expect(calls[1]!.body).toMatchObject({ open: false });

  // The layout holds inside the page, on this screen size.
  const spill = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(spill).toBeLessThanOrEqual(1);

  // Moderation: the reported message is shown, and removing it needs a reason.
  await page.goto(
    `/e2e/harness.html?path=${encodeURIComponent("/admin/moderation")}`,
  );
  await page
    .getByRole("button", { name: "Open the admin workspace" })
    .click({ timeout: 60_000 });
  const reports = page.getByRole("region", { name: "Secret Santa reports" });
  await expect(reports.getByText("A reported message body")).toBeVisible();
  await reports.getByRole("button", { name: "Remove message" }).click();
  await expect(reports.getByRole("alert")).toContainText("short reason");
  expect(calls).toHaveLength(4); // nothing was sent without a reason
  await reports
    .getByLabel("Reason for the action")
    .fill("Unkind to another villager");
  await reports.getByRole("button", { name: "Remove message" }).click();
  await expect(
    reports.getByText("No open Secret Santa reports."),
  ).toBeVisible();
  expect(calls.at(-1)).toEqual({
    path: "/v1/admin/secret-santa/reports/ssreport_1",
    body: { action: "remove_message", reason: "Unkind to another villager" },
  });
  if (process.env.SANTA_SHOTS)
    await page.screenshot({
      path: `${process.env.SANTA_SHOTS}/admin-${test.info().project.name}-reports.png`,
    });
  const spillModeration = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(spillModeration).toBeLessThanOrEqual(1);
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

// Profiling probe, not a pass/fail test: run with `PERF=1` to print numbers.
type Perf = {
  calls: number;
  triangles: number;
  points: number;
  geometries: number;
  textures: number;
  programs: number;
};

(process.env.PERF ? test : test.skip)(
  "profile the village",
  async ({ page }) => {
    test.setTimeout(240_000);
    await mockServices(page);
    await page.addInitScript((tier) => {
      window.localStorage.setItem("fb:perf", "1");
      if (tier) window.localStorage.setItem("fb:graphics", tier);
    }, process.env.PERF_TIER ?? "");
    const started = Date.now();
    await page.goto("/e2e/harness.html?path=%2F");
    await page.waitForFunction(
      () => Boolean((window as never as { __fbPerf?: unknown }).__fbPerf),
      null,
      { timeout: 90_000 },
    );
    await page.waitForFunction(
      () => (window as never as { __fbPerf: () => Perf }).__fbPerf().calls > 0,
      null,
      { timeout: 90_000 },
    );
    const loadMs = Date.now() - started;
    await page.waitForTimeout(4_000);
    const result = await page.evaluate(async () => {
      const frames: number[] = [];
      let last = performance.now();
      const end = last + 8_000;
      await new Promise<void>((resolve) => {
        const tick = (now: number) => {
          frames.push(now - last);
          last = now;
          if (now < end) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
      frames.shift();
      const sorted = [...frames].sort((a, b) => a - b);
      const pick = (q: number) => sorted[Math.floor(q * (sorted.length - 1))]!;
      const mean = frames.reduce((a, b) => a + b, 0) / frames.length;
      const memory = (
        performance as unknown as { memory?: { usedJSHeapSize: number } }
      ).memory;
      return {
        fps: Math.round(1000 / mean),
        meanMs: +mean.toFixed(1),
        p50: +pick(0.5).toFixed(1),
        p95: +pick(0.95).toFixed(1),
        p99: +pick(0.99).toFixed(1),
        heapMB: memory ? Math.round(memory.usedJSHeapSize / 1048576) : null,
        renderer: (window as never as { __fbPerf: () => Perf }).__fbPerf(),
      };
    });
    const resources = await page.evaluate(() => {
      const entries = performance.getEntriesByType(
        "resource",
      ) as PerformanceResourceTiming[];
      const total = entries.reduce(
        (sum, e) => sum + (e.transferSize || e.encodedBodySize || 0),
        0,
      );
      const largest = [...entries]
        .sort(
          (x, y) =>
            (y.transferSize || y.encodedBodySize) -
            (x.transferSize || x.encodedBodySize),
        )
        .slice(0, 8)
        .map(
          (e) =>
            `${Math.round((e.transferSize || e.encodedBodySize) / 1024)}KB ${new URL(e.name).pathname.split("/").slice(-2).join("/")}`,
        );
      return {
        requests: entries.length,
        transferMB: +(total / 1048576).toFixed(1),
        largest,
      };
    });
    console.log(
      "PERFRESULT",
      JSON.stringify({ loadMs, ...result, ...resources }),
    );
    console.log(
      "PERFSCENE",
      JSON.stringify((result.renderer as { scene: unknown }).scene),
    );
  },
);

test("the village and its HUD follow the window as it grows, shrinks and rotates, with a menu open", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await enterVillage(page);
  const measure = () =>
    page.evaluate(() => {
      const canvas = document.querySelector(".fb-3d-world canvas");
      const header = document.querySelector(".fb-3d-hud--top");
      const frosty = document.querySelector(".fb-frosty-launcher");
      const box = (e: Element | null) => e?.getBoundingClientRect() ?? null;
      return {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        canvasW: box(canvas)?.width ?? 0,
        canvasH: box(canvas)?.height ?? 0,
        bufferW: (canvas as HTMLCanvasElement).width,
        headerRight: box(header)?.right ?? 0,
        frostyRight: box(frosty)?.right ?? 0,
        frostyBottom: box(frosty)?.bottom ?? 0,
        scrollW: document.documentElement.scrollWidth,
      };
    });
  const sizes = [
    [1440, 900],
    [900, 700],
    [600, 800],
    [1920, 1000],
    [1100, 800],
    [390, 844],
    [844, 390], // a phone turned sideways
    [390, 844],
    [1440, 900],
  ] as const;
  for (const [index, [rawWidth, rawHeight]] of sizes.entries()) {
    // An upright phone is turned in the touch-phone project (see phoneSized).
    const { width, height } = phoneSized({
      width: rawWidth,
      height: rawHeight,
    });
    await page.setViewportSize({ width, height });
    // Open and close a menu part-way through, so resizes happen with it open.
    if (index === 3) await page.locator(".fb-3d-player-menu > summary").click();
    await expect
      .poll(async () => Math.round((await measure()).canvasW), {
        message: `canvas width at ${width}x${height}`,
        timeout: 10_000,
      })
      .toBe(width);
    const m = await measure();
    const label = `${width}x${height}`;
    expect(m.canvasH, label).toBeGreaterThan(height - 4);
    expect(m.canvasH, label).toBeLessThanOrEqual(height + 1);
    expect(m.scrollW, `${label}: no sideways scroll`).toBeLessThanOrEqual(
      width,
    );
    expect(
      m.headerRight,
      `${label}: HUD inside the window`,
    ).toBeLessThanOrEqual(width + 1);
    expect(
      m.frostyRight,
      `${label}: Frosty inside the window`,
    ).toBeLessThanOrEqual(width + 1);
    expect(m.frostyBottom, label).toBeLessThanOrEqual(height + 1);
    // The renderer's own buffer follows too (device pixel ratio is 1 here).
    expect(m.bufferW, `${label}: render buffer`).toBeGreaterThanOrEqual(width);
    if (index === 4) await page.keyboard.press("Escape"); // close the menu again
  }
});

test("the centred banner stays centred, clear of the controls, and names each place", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await mockServices(page);
  // The candy shop is built from stage 2, and this test walks into it.
  // Only this test shows the stage card: it needs a village with milestones.
  await page.route("**/v1/community/level", (route) =>
    route.fulfill({
      status: 200,
      json: response({
        eligiblePlayers: 1,
        communityLevel: 6,
        averageLevel: 1,
        nextStageAt: 6,
        totalContributionsCount: 0,
        currentStage: 2,
        visualStateId: "seedling",
        milestones: [
          { stage: 1, thresholdPoints: 0 },
          { stage: 2, thresholdPoints: 6 },
        ],
        nextMilestone: null,
      }),
    }),
  );
  await page.goto("/e2e/harness.html?path=%2F");
  await expect(
    page.getByRole("heading", { name: "Winter Village" }),
  ).toBeVisible();
  // The stage card sits at the top-left of the village.
  await expect(page.locator(".fb-progress")).toBeVisible({ timeout: 30_000 });
  type Rect = { left: number; right: number; top: number; bottom: number };
  const rects = () =>
    page.evaluate(() => {
      const r = (e: Element): Rect => {
        const b = e.getBoundingClientRect();
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
      };
      const banner = document.querySelector(".fb-banner");
      const controls = [
        ...document.querySelectorAll(
          ".fb-3d-hud--top .fb-3d-back, .fb-3d-hud--top .fb-progress, .fb-3d-hud--top .fb-3d-hud__tools > *",
        ),
      ]
        .map(r)
        .filter((box) => box.right - box.left > 2);
      return {
        width: window.innerWidth,
        banner: banner ? r(banner) : null,
        title: r(document.querySelector(".fb-banner__title")!),
        place: document.querySelector(".fb-banner__place")?.textContent ?? "",
        controls,
      };
    });
  const overlaps = (a: Rect, b: Rect) =>
    a.left < b.right &&
    b.left < a.right &&
    a.top < b.bottom &&
    b.top < a.bottom;
  const check = async (label: string) => {
    const m = await rects();
    if (!m.banner) throw new Error(`${label}: no banner`);
    const centre = (m.title.left + m.title.right) / 2;
    expect(
      Math.abs(centre - m.width / 2),
      `${label}: title centred`,
    ).toBeLessThan(2);
    expect(m.title.left, label).toBeGreaterThanOrEqual(0);
    expect(m.title.right, label).toBeLessThanOrEqual(m.width + 1);
    for (const control of m.controls)
      expect(
        overlaps(m.banner, control),
        `${label}: banner over a control`,
      ).toBe(false);
    return m;
  };

  for (const [width, height] of [
    [1920, 1000],
    [1440, 900],
    [1200, 800],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [360, 640],
    [1440, 900],
  ] as const) {
    await page.setViewportSize(phoneSized({ width, height }));
    await page.waitForTimeout(300);
    if (process.env.SHOTS)
      await page.screenshot({
        path: `${process.env.SHOTS}/banner-village-${width}.png`,
        clip: { x: 0, y: 0, width, height: Math.min(height, 260) },
      });
    await check(`village ${width}x${height}`);
  }

  // Into a place: the back button joins the left, the name appears beneath
  // the same title, and the title does not move.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('[data-location-id="candy-shop"]').dispatchEvent("click");
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-focused-location-id",
    "candy-shop",
  );
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize(phoneSized({ width, height }));
    await page.waitForTimeout(300);
    const m = await check(`candy shop ${width}x${height}`);
    if (process.env.SHOTS)
      await page.screenshot({
        path: `${process.env.SHOTS}/banner-shop-${width}.png`,
        clip: { x: 0, y: 0, width, height: Math.min(height, 260) },
      });
    expect(m.place.length, "the place is named").toBeGreaterThan(0);
  }
  await expect(page.locator(".fb-banner__place")).toContainText(/candy/i);

  // A dark indoor room: the same banner, the same rules.
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize(phoneSized({ width, height }));
    await page.goto("/e2e/harness.html?path=%2Fcottage");
    await expect(page.locator(".fb-banner__title")).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForTimeout(1_500);
    if (process.env.SHOTS)
      await page.screenshot({
        path: `${process.env.SHOTS}/banner-cottage-${width}.png`,
        clip: { x: 0, y: 0, width, height: Math.min(height, 260) },
      });
    await check(`cottage ${width}x${height}`);
  }
  await expect(
    page.getByRole("heading", { name: "Winter Village" }),
  ).toBeVisible();
});

const obsTx = (
  c: string,
  status: "pending" | "confirmed" | "failed",
  submittedAt: string,
) => ({
  hash: hex(c),
  chainId: 80002,
  networkName: "Polygon Amoy Testnet",
  eventType: "purchase_receipts",
  description:
    "Recorded 2 Snowflake purchase receipts from the FrostBound community.",
  status,
  submittedAt,
  confirmedAt: status === "confirmed" ? submittedAt : null,
  blockNumber: status === "pending" ? null : 15200000,
  purchaseReceipts: 2,
  refundReceipts: 0,
  snowflakesRecorded: 30,
  explorerUrl: `https://amoy.polygonscan.com/tx/${hex(c)}`,
});

async function enterObservatory(page: Page) {
  const world = page.locator(".fb-3d-world");
  await page
    .locator('[data-location-id="lookout-telescope"]')
    .dispatchEvent("click");
  await expect(page).toHaveURL(/\/observatory$/);
  await expect(world).toHaveAttribute("data-environment", "room:observatory");
  const dialog = await openSurface(
    page,
    "Look through the telescope",
    "Transaction Observatory",
  );
  return {
    world,
    dialog,
    panel: dialog.getByRole("region", { name: "Transaction Observatory" }),
  };
}

test("the Observatory shows the community's public activity, pages and refreshes it, and opens details and PolygonScan safely", async ({
  page,
}) => {
  const requested: string[] = [];
  let feedCalls = 0;
  await enterVillage(page);
  // Registered after the shared mocks, so these take precedence.
  await page.route("**/v1/observatory/**", async (route) => {
    const url = new URL(route.request().url());
    requested.push(`${url.pathname}${url.search}`);
    let data: unknown;
    if (url.pathname === "/v1/observatory/feed") {
      feedCalls += 1;
      const status = url.searchParams.get("status");
      if (url.searchParams.get("cursor") === "p2")
        data = {
          items: [
            obsTx("d", "confirmed", "2026-12-16T11:00:00.000Z"),
            obsTx("c", "failed", "2026-12-16T10:00:00.000Z"),
          ],
          nextCursor: null,
          available: true,
          recording: true,
        };
      else if (status === "failed")
        data = {
          items: [obsTx("c", "failed", "2026-12-16T10:00:00.000Z")],
          nextCursor: null,
          available: true,
          recording: true,
        };
      else
        data = {
          items: [
            // A refresh brings a newer one to the top.
            ...(feedCalls >= 3
              ? [obsTx("f", "confirmed", "2026-12-16T13:00:00.000Z")]
              : []),
            obsTx("e", "pending", "2026-12-16T12:00:00.000Z"),
            obsTx("d", "confirmed", "2026-12-16T11:00:00.000Z"),
          ],
          nextCursor: "p2",
          available: true,
          recording: true,
        };
    } else {
      const hash = url.pathname.split("/").pop()!;
      const found = [
        obsTx("e", "pending", "2026-12-16T12:00:00.000Z"),
        obsTx("d", "confirmed", "2026-12-16T11:00:00.000Z"),
      ].find((tx) => tx.hash === hash);
      await route.fulfill({
        status: found ? 200 : 404,
        contentType: "application/json",
        body: JSON.stringify(
          found
            ? { data: found, requestId: "e2e" }
            : { error: { code: "NOT_FOUND", message: "no" }, requestId: "e2e" },
        ),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data, requestId: "e2e" }),
    });
  });
  const { world, dialog, panel } = await enterObservatory(page);
  await expect(panel).toBeVisible({ timeout: 30_000 });

  // The scope is stated plainly and nothing personal is offered.
  const scope = panel.getByTestId("observatory-purpose");
  await expect(scope).toContainText("FrostBound community");
  await expect(scope).toContainText("not a complete blockchain explorer");
  await expect(scope).toContainText("Purchase History");
  await expect(panel).not.toContainText(/my transactions|metamask|@/i);

  // Newest first, pending and confirmed told apart, and no duplicates.
  const cards = panel.getByRole("list", { name: "Recent transactions" });
  await expect(cards.getByRole("listitem")).toHaveCount(2);
  await expect(cards.getByRole("listitem").first()).toContainText("Pending");
  await expect(cards.getByRole("listitem").nth(1)).toContainText("Confirmed");

  // Load more adds the next page; the repeated transaction appears once.
  await panel.getByRole("button", { name: "Load more" }).click();
  await expect(cards.getByRole("listitem")).toHaveCount(3);
  await expect(cards.getByRole("listitem").nth(2)).toContainText("Failed");
  await expect(panel).toContainText("everything recorded so far");

  // Refresh brings the newest to the top without repeating anything.
  await panel.getByRole("button", { name: /Refresh/ }).click();
  await expect(cards.getByRole("listitem").first()).toContainText("Confirmed");
  await expect(cards.getByRole("listitem")).toHaveCount(3);

  // The status filter asks the server for that status only.
  await panel.getByRole("button", { name: "Failed", exact: true }).click();
  await expect(cards.getByRole("listitem")).toHaveCount(1);
  await panel.getByRole("button", { name: "All", exact: true }).click();
  await expect(cards.getByRole("listitem")).toHaveCount(3);

  // A pending transaction's details: no block yet, and a safe link to it.
  await cards.getByRole("button", { name: /Pending transaction/ }).click();
  const detail = panel.getByRole("article", { name: "Transaction details" });
  await expect(detail).toContainText("Not in a block yet");
  await expect(detail).toContainText("Polygon Amoy Testnet");
  await expect(detail).toContainText(hex("e"));
  const link = detail.getByRole("link", { name: "View on PolygonScan" });
  await expect(link).toHaveAttribute(
    "href",
    `https://amoy.polygonscan.com/tx/${hex("e")}`,
  );
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(link).toHaveAttribute("rel", /noreferrer/);
  await detail.getByRole("button", { name: /Back to activity/ }).click();

  // A confirmed one shows its block.
  await cards
    .getByRole("button", { name: /Confirmed transaction/ })
    .nth(1)
    .click();
  await expect(detail).toContainText("15200000");
  await detail.getByRole("button", { name: /Back to activity/ }).click();

  // Only the public, read-only observatory endpoints were called.
  expect(
    requested.every(
      (path) =>
        path.startsWith("/v1/observatory/feed") ||
        /^\/v1\/observatory\/transactions\/0x[0-9a-f]{64}$/.test(path),
    ),
  ).toBe(true);
  expect(requested.some((path) => path.includes("/me"))).toBe(false);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Back to Village" }).click();
  await expect(world).toHaveAttribute("data-environment", "village");
  await expect(page).not.toHaveURL(/\/observatory$/);
});

test("the Observatory explains an empty feed, an unconnected one and an outage, and never shows sample data as real", async ({
  page,
}) => {
  let mode: "empty" | "off" | "down" = "empty";
  await enterVillage(page);
  await page.route("**/v1/observatory/**", async (route) => {
    if (mode === "down")
      return route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: "OBSERVATORY_UNAVAILABLE", message: "Unavailable" },
          requestId: "e2e",
        }),
      });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          items: [],
          nextCursor: null,
          available: mode === "empty",
          recording: true,
        },
        requestId: "e2e",
      }),
    });
  });
  const { panel } = await enterObservatory(page);
  await expect(panel).toContainText("No transactions have been published yet", {
    timeout: 30_000,
  });
  await expect(panel.getByRole("list")).toHaveCount(0);

  mode = "off";
  await panel.getByRole("button", { name: /Refresh/ }).click();
  await expect(panel).toContainText("not connected in this environment");
  await expect(panel).toContainText(
    "No sample transactions are displayed as real",
  );

  mode = "down";
  await panel.getByRole("button", { name: /Refresh/ }).click();
  await expect(panel.getByRole("alert")).toContainText(
    "cannot read FrostBound's blockchain activity",
  );
  await expect(panel.getByRole("link")).toHaveCount(0);
});

/* ---- The village's population grows with the community ----------------- */

interface CrowdReading {
  present: number;
  full: number;
  light: number;
  seen: number;
  goal: number;
  ids: number;
  closest: number;
  overlapping: number;
  atDoors: number;
  busiest: number;
  zones: Record<string, number>;
  calls: number;
  triangles: number;
  ms: number;
  stepMs: number;
}

const THRESHOLDS = [10, 15, 23, 33];
function levelReply(
  stage: number,
  communityLevel: number,
  manual = false,
  automatic = stage,
) {
  return {
    status: 200,
    json: {
      data: {
        currentStage: stage,
        automaticStage: automatic,
        stageMode: manual ? "manual" : "automatic",
        communityLevel,
        eligiblePlayers: 10,
        averageLevel: communityLevel / 10,
        nextStageAt: THRESHOLDS[stage] ?? null,
        totalContributionsCount: 0,
        visualStateId: `stage-${stage}`,
        milestones: THRESHOLDS.map((thresholdPoints, i) => ({
          stage: i + 1,
          thresholdPoints,
          unlocked: i + 1 <= stage,
        })),
        nextMilestone: null,
      },
      requestId: "e2e",
      timestamp: new Date().toISOString(),
    },
  };
}

async function openCrowd(
  page: Page,
  stage: number,
  level: number,
  manual = false,
  automatic = stage,
  query = "",
) {
  await page.addInitScript(() => window.localStorage.setItem("fb:perf", "1"));
  await mockServices(page);
  await page.route("**/v1/community/level", (route) =>
    route.fulfill(levelReply(stage, level, manual, automatic)),
  );
  await page.goto(`/e2e/harness.html?path=${encodeURIComponent("/")}${query}`);
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-village-stage",
    String(stage),
    { timeout: 90_000 },
  );
}

const crowdCanvas = (page: Page) => page.locator(".fb-3d-world canvas");

async function readCrowd(page: Page): Promise<CrowdReading> {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      ".fb-3d-world canvas",
    );
    // The village can be between mounts (a stage change); report an empty
    // crowd so a poll keeps waiting instead of throwing.
    if (!canvas)
      return {
        present: 0,
        full: 0,
        light: 0,
        seen: 0,
        goal: 0,
        ids: 0,
        closest: 99,
        overlapping: 0,
        atDoors: 0,
        busiest: 0,
        zones: {},
        calls: 0,
        triangles: 0,
        ms: 0,
        stepMs: 0,
      };
    const w = window as unknown as {
      __population?: {
        agents: {
          id: number;
          x: number;
          z: number;
          alpha: number;
          moving: boolean;
        }[];
        entrances: { point: [number, number] }[];
        groups: {
          zone: { id: string };
          members: object[];
          leaving: boolean;
        }[];
      };
      __fbPerf?: () => { calls: number; triangles: number };
    };
    const agents = (w.__population?.agents ?? []).filter((a) => a.alpha > 0.99);
    // Members of one group may stand close: a dancing pair, a choir.
    const together = new Map<object, number>();
    (w.__population?.groups ?? []).forEach((g, i) =>
      g.members.forEach((m) => together.set(m, i)),
    );
    let closest = Infinity;
    let overlapping = 0;
    let busiest = 0;
    for (const a of agents) {
      let near = 0;
      for (const b of agents) {
        if (a === b) continue;
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (together.get(a) === together.get(b)) continue;
        closest = Math.min(closest, d);
        if (d < 0.4) overlapping++;
        if (d < 6) near++;
      }
      busiest = Math.max(busiest, near + 1);
    }
    const atDoors = agents.filter(
      (a) =>
        !a.moving &&
        (w.__population?.entrances ?? []).some(
          (e) => Math.hypot(a.x - e.point[0], a.z - e.point[1]) < 1.2,
        ),
    ).length;
    const zones: Record<string, number> = {};
    for (const g of w.__population?.groups ?? [])
      if (!g.leaving)
        zones[g.zone.id] = (zones[g.zone.id] ?? 0) + g.members.length;
    const perf = w.__fbPerf?.();
    return {
      present: Number(canvas.dataset.villagers),
      full: Number(canvas.dataset.crowdFull),
      light: Number(canvas.dataset.crowdLight),
      seen: Number(canvas.dataset.crowdSeen),
      goal: Number(canvas.dataset.crowdGoal),
      // Everyone in the village, arriving or leaving or not: each only once.
      ids: new Set((w.__population?.agents ?? []).map((a) => a.id)).size,
      closest,
      overlapping: overlapping / 2,
      atDoors,
      busiest,
      zones,
      calls: perf?.calls ?? 0,
      triangles: perf?.triangles ?? 0,
      ms: Number(canvas.dataset.crowdMs),
      stepMs: Number(canvas.dataset.crowdStepMs),
    };
  });
}

const STAGES_FOR_CROWD = [
  { stage: 1, level: 12, range: [8, 12], name: "dormant" },
  { stage: 2, level: 19, range: [20, 30], name: "awakening" },
  { stage: 3, level: 28, range: [45, 60], name: "festive" },
  { stage: 4, level: 38, range: [80, 100], name: "grand" },
] as const;

for (const { stage, level, range, name } of STAGES_FOR_CROWD)
  test(`the village holds its ${name} crowd (stage ${stage}), placed with room to spare`, async ({
    page,
  }, info) => {
    test.setTimeout(400_000);
    const mobile = info.project.name.startsWith("mobile");
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openCrowd(page, stage, level);
    const [low, high] = range;
    const want = (n: number) => (mobile ? Math.round(n * 0.6) : n);
    // The crowd is in place when the village opens, whatever the stage.
    await expect
      .poll(async () => (await readCrowd(page)).present, { timeout: 120_000 })
      .toBeGreaterThanOrEqual(want(low));
    await page.waitForTimeout(4000);
    const reading = await readCrowd(page);
    console.log(
      `CROWD ${info.project.name} stage ${stage}`,
      JSON.stringify(reading),
    );
    const dir = process.env.CROWD_SHOTS;
    if (dir) {
      await crowdCanvas(page).screenshot({
        path: `${dir}/crowd-${info.project.name}-stage${stage}.png`,
      });
      // The same spot, from further away and from close to the tree.
      for (const [label, wheel] of [
        ["wide", 700],
        ["near", -2400],
      ] as const) {
        await page.mouse.move(720, 500);
        await page.mouse.wheel(0, wheel);
        await page.waitForTimeout(2500);
        await crowdCanvas(page).screenshot({
          path: `${dir}/crowd-${info.project.name}-stage${stage}-${label}.png`,
        });
        await page.mouse.wheel(0, -wheel);
      }
    }
    expect(reading.present).toBeGreaterThanOrEqual(want(low) - 2);
    expect(reading.present).toBeLessThanOrEqual(want(high) + 2);
    // Nobody is counted twice, and nobody stands on someone else.
    expect(reading.ids).toBe(reading.present);
    // Walkers ease apart once they are closer than 0.55 m, one step at a
    // time, so two people passing can touch for a moment. Standing apart is
    // what placement guarantees: nobody may stay overlapped.
    await expect
      .poll(async () => (await readCrowd(page)).overlapping, {
        timeout: 8_000,
        intervals: [250],
      })
      .toBe(0);
    expect(reading.atDoors).toBe(0);
    expect(reading.full).toBeLessThanOrEqual(mobile ? 8 : 24);
    expect(reading.full + reading.light).toBe(reading.seen);
    expect(errors).toEqual([]);
  });

test("the crowd grows with every community level, obeys an administrator's stage and never duplicates anyone", async ({
  page,
}, info) => {
  test.setTimeout(1_200_000);
  const mobile = info.project.name.startsWith("mobile");
  const want = (n: number) => (mobile ? Math.round(n * 0.6) : n);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let reply = levelReply(1, 12);
  await page.addInitScript(() => window.localStorage.setItem("fb:perf", "1"));
  await mockServices(page);
  await page.route("**/v1/community/level", (route) => route.fulfill(reply));
  await page.goto(`/e2e/harness.html?path=${encodeURIComponent("/")}`);
  const world = page.locator(".fb-3d-world");
  await expect(world).toHaveAttribute("data-village-stage", "1", {
    timeout: 90_000,
  });

  const goalIs = (n: number) =>
    expect(crowdCanvas(page)).toHaveAttribute(
      "data-crowd-goal",
      String(want(n)),
      { timeout: 120_000 },
    );
  const change = async (
    next: ReturnType<typeof levelReply>,
    stage: number,
    goal: number,
  ) => {
    reply = next;
    await page.evaluate(() => window.dispatchEvent(new Event("fb:rewards")));
    await expect(world).toHaveAttribute("data-village-stage", String(stage), {
      timeout: 60_000,
    });
    await goalIs(goal);
  };
  const settle = async (low: number, high: number) => {
    await expect
      .poll(async () => (await readCrowd(page)).present, { timeout: 420_000 })
      .toBeGreaterThanOrEqual(want(low) - 3);
    await expect
      .poll(async () => (await readCrowd(page)).present, { timeout: 420_000 })
      .toBeLessThanOrEqual(want(high) + 3);
    const reading = await readCrowd(page);
    // Nobody is in the village twice, and the ground is never overfull.
    expect(reading.ids).toBe(reading.present);
    return reading;
  };

  await goalIs(10);
  await settle(8, 12);

  // Intermediate levels inside Awakening: a different crowd at each.
  await change(levelReply(2, 15), 2, 20);
  await change(levelReply(2, 19), 2, 25);
  await change(levelReply(2, 22), 2, 29);
  await settle(20, 30);

  // The last stage: 80 to 100 villagers, and more with each further level.
  await change(levelReply(4, 33), 4, 80);
  await change(levelReply(4, 38), 4, 90);
  const grand = await settle(80, 100);
  console.log(`CROWD ${info.project.name} grown`, JSON.stringify(grand));
  expect(grand.full).toBeLessThanOrEqual(mobile ? 8 : 24);

  // An administrator sets Awakening although the community has earned more:
  // the crowd goes home, and the village is drawn at that stage.
  await change(levelReply(2, 38, true, 4), 2, 25);
  const awakening = await settle(20, 30);
  expect(awakening.present).toBeLessThan(grand.present);
  expect(Object.keys(awakening.zones)).not.toContain("ring");

  // ...and sets the final stage again: everyone comes back, nobody twice.
  await change(levelReply(4, 0, true, 1), 4, 90);
  await settle(80, 100);

  // Back to the community's own progress.
  await change(levelReply(3, 28), 3, 53);
  await settle(45, 60);
  expect(errors).toEqual([]);
});

/* ---- Decorations grow with the village --------------------------------- */

interface DecorReading {
  progress: number;
  total: number;
  counts: Record<string, number>;
  calls: number;
  triangles: number;
}

const VIEWS = [
  ["square", 0, 0, undefined],
  ["street", 0, 17, 26],
  ["market", -36, -7, 26],
  ["cottages", 26, 33, 26],
  ["bridge", -4, 38, 26],
  ["cocoa", 33, 17, 26],
  ["overview", 0, 0, 80],
] as const;

async function readDecor(page: Page): Promise<DecorReading> {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      ".fb-3d-world canvas",
    );
    const perf = (
      window as unknown as {
        __fbPerf?: () => { calls: number; triangles: number };
      }
    ).__fbPerf?.();
    // The scene remounts when the stage changes, so the canvas can be briefly
    // absent. Answer "not ready yet", exactly as for an unset attribute, so a
    // poll over this reading retries instead of throwing.
    if (!canvas)
      return {
        progress: Number.NaN,
        total: Number.NaN,
        counts: {},
        calls: perf?.calls ?? 0,
        triangles: perf?.triangles ?? 0,
      };
    return {
      progress: Number(canvas.dataset.decorProgress),
      total: Number(canvas.dataset.decor),
      counts: JSON.parse(canvas.dataset.decorCounts ?? "{}"),
      calls: perf?.calls ?? 0,
      triangles: perf?.triangles ?? 0,
    };
  });
}

for (const { stage, level } of STAGES_FOR_CROWD)
  test(`the village is decorated for stage ${stage}`, async ({
    page,
  }, info) => {
    test.setTimeout(500_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openCrowd(page, stage, level);
    await expect
      .poll(async () => (await readDecor(page)).total, { timeout: 120_000 })
      .toBeGreaterThan(0);
    const reading = await readDecor(page);
    console.log(
      `DECOR ${info.project.name} stage ${stage}`,
      JSON.stringify(reading),
    );
    const dir = process.env.DECOR_SHOTS;
    if (dir && !info.project.name.startsWith("mobile"))
      for (const [name, x, z, distance] of VIEWS) {
        await page.evaluate(
          ([vx, vz, vd]) =>
            (
              window as unknown as {
                __view: (x: number, z: number, d?: number) => void;
              }
            ).__view(vx as number, vz as number, vd as number | undefined),
          [x, z, distance] as const,
        );
        await page.waitForTimeout(2500);
        await crowdCanvas(page).screenshot({
          path: `${dir}/decor-stage${stage}-${name}.png`,
        });
      }
    if (dir && !info.project.name.startsWith("mobile")) {
      // Close to the first of each kind, which every stage has.
      const spots = await page.evaluate(() => {
        const l = (
          window as unknown as {
            __decor: {
              layout: {
                posts: { x: number; z: number }[];
                wreaths: { x: number; z: number }[];
                gifts: { x: number; z: number }[];
                models: { kind: string; x: number; z: number }[];
              };
            };
          }
        ).__decor.layout;
        const model = (kind: string) => l.models.find((m) => m.kind === kind);
        return {
          post: l.posts[0],
          wreath: l.wreaths[0],
          gift: l.gifts[0],
          tree: model("tree"),
          snowman: model("snowman"),
        };
      });
      for (const [name, at] of Object.entries(spots)) {
        if (!at) continue;
        await page.evaluate(
          ([x, z]) =>
            (
              window as unknown as {
                __view: (x: number, z: number, d: number) => void;
              }
            ).__view(x as number, z as number, 11),
          [at.x, at.z] as const,
        );
        await page.waitForTimeout(2000);
        await crowdCanvas(page).screenshot({
          path: `${dir}/close-stage${stage}-${name}.png`,
        });
      }
    }
    expect(errors).toEqual([]);
  });

test("decorations follow the community, obey an administrator's stage and return to automatic", async ({
  page,
}, info) => {
  test.skip(info.project.name.startsWith("mobile"), "desktop timing only");
  test.setTimeout(900_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let reply = levelReply(1, 12);
  await mockServices(page);
  await page.route("**/v1/community/level", (route) => route.fulfill(reply));
  await page.goto(`/e2e/harness.html?path=${encodeURIComponent("/")}`);
  const world = page.locator(".fb-3d-world");
  await expect(world).toHaveAttribute("data-village-stage", "1", {
    timeout: 90_000,
  });
  const read = async () => {
    const r = await readDecor(page);
    // Nothing is counted twice, whichever way the village got here.
    expect(Object.values(r.counts).every((n) => Number.isInteger(n))).toBe(
      true,
    );
    return r;
  };
  const progressIs = async (stage: number, p: number | "above") => {
    await expect(world).toHaveAttribute("data-village-stage", String(stage), {
      timeout: 60_000,
    });
    await expect
      .poll(async () => (await read()).progress, { timeout: 60_000 })
      .toBeGreaterThanOrEqual(stage);
    if (p !== "above")
      await expect
        .poll(async () => (await read()).progress, { timeout: 60_000 })
        .toBeCloseTo(p, 2);
    return read();
  };
  const change = async (next: ReturnType<typeof levelReply>) => {
    reply = next;
    await page.evaluate(() => window.dispatchEvent(new Event("fb:rewards")));
  };

  await expect
    .poll(async () => (await read()).total, { timeout: 120_000 })
    .toBeGreaterThan(0);
  const dormant = await progressIs(1, 1.2);

  // Awakening: at the threshold, then growing with every level.
  await change(levelReply(2, 15));
  const awake = await progressIs(2, 2);
  expect(awake.total).toBeGreaterThan(dormant.total);
  await change(levelReply(2, 19));
  await expect
    .poll(async () => (await read()).total, { timeout: 60_000 })
    .toBeGreaterThan(awake.total);
  const mid = await read();
  await change(levelReply(2, 22));
  await expect
    .poll(async () => (await read()).total, { timeout: 60_000 })
    .toBeGreaterThan(mid.total);
  const late = await read();
  expect(late.progress).toBeLessThan(3);

  // The final stage: the fullest village, and at its own level never more.
  await change(levelReply(4, 33));
  const grand = await progressIs(4, 4);
  expect(grand.total).toBeGreaterThan(late.total * 2);
  await change(levelReply(4, 50));
  expect((await progressIs(4, 4)).counts).toEqual(grand.counts);

  // An administrator sets Awakening although the community has earned more:
  // exactly Awakening's decorations, the same as at that stage's threshold.
  await change(levelReply(2, 50, true, 4));
  const manual = await progressIs(2, 2);
  expect(manual.counts).toEqual(awake.counts);
  expect(manual.total).toBeLessThan(grand.total);

  // The same stage by an administrator and by the community: identical.
  await change(levelReply(4, 0, true, 1));
  expect((await progressIs(4, 4)).counts).toEqual(grand.counts);

  // Back to the community's own progress: the intermediate level returns, and
  // nothing is left over from the administrator's stages.
  await change(levelReply(2, 22));
  await progressIs(2, "above");
  expect((await read()).total).toBe(late.total);
  await change(levelReply(1, 12));
  expect((await progressIs(1, 1.2)).counts).toEqual(dormant.counts);
  expect(errors).toEqual([]);
});

test("an administrator's stage preview dresses the village at that stage only", async ({
  page,
}, info) => {
  test.skip(info.project.name.startsWith("mobile"), "desktop timing only");
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mockServices(page);
  await page.route("**/v1/admin/context", (route) =>
    route.fulfill({
      status: 200,
      json: {
        data: { roles: ["admin"], modules: [] },
        requestId: "e2e",
        timestamp: new Date().toISOString(),
      },
    }),
  );
  await page.route("**/v1/community/level", (route) =>
    route.fulfill(levelReply(2, 22)),
  );
  await page.goto("/e2e/harness.html?path=%2F%3FpreviewStage%3D4%26stage%3D4");
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-village-stage",
    "4",
    { timeout: 90_000 },
  );
  await expect
    .poll(async () => (await readDecor(page)).progress, { timeout: 120_000 })
    .toBe(4);
  const preview = await readDecor(page);
  // A preview is the full stage, not the community's 22 and a bit.
  expect(preview.total).toBeGreaterThan(2500);
  expect(errors).toEqual([]);
});

/* ---- Profiling: decorations alone, the crowd alone, and both ------------ */

test("profile the decoration layer apart from and with the full crowd", async ({
  page,
}, info) => {
  test.skip(
    !process.env.PROFILE_DECOR || info.project.name.startsWith("mobile"),
    "set PROFILE_DECOR=1 to profile",
  );
  test.setTimeout(900_000);
  await openCrowd(page, 4, 38);
  await expect
    .poll(async () => (await readDecor(page)).total, { timeout: 120_000 })
    .toBeGreaterThan(3000);
  await expect
    .poll(async () => (await readCrowd(page)).present, { timeout: 420_000 })
    .toBeGreaterThanOrEqual(80);
  const sample = async (decor: boolean, crowd: boolean) => {
    await page.evaluate(
      ([d, c]) => {
        const w = window as unknown as {
          __decor: { built: { group: { visible: boolean } } };
          __crowdRoots: { visible: boolean }[];
        };
        w.__decor.built.group.visible = d as boolean;
        w.__crowdRoots.forEach((g) => (g.visible = c as boolean));
      },
      [decor, crowd] as const,
    );
    await page.waitForTimeout(4000);
    return page.evaluate(async () => {
      const w = window as unknown as {
        __fbPerf: () => {
          calls: number;
          triangles: number;
          geometries: number;
          textures: number;
        };
      };
      const frames: number[] = [];
      const calls: number[] = [];
      const triangles: number[] = [];
      let last = performance.now();
      const end = last + 12_000;
      await new Promise<void>((done) => {
        const tick = (now: number) => {
          frames.push(now - last);
          last = now;
          const perf = w.__fbPerf();
          calls.push(perf.calls);
          triangles.push(perf.triangles);
          if (now < end) requestAnimationFrame(tick);
          else done();
        };
        requestAnimationFrame(tick);
      });
      const median = (xs: number[]) =>
        [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
      const mem = (
        performance as unknown as { memory?: { usedJSHeapSize: number } }
      ).memory;
      const perf = w.__fbPerf();
      return {
        samples: frames.length,
        frameMs: Math.round(median(frames)),
        calls: median(calls),
        triangles: median(triangles),
        geometries: perf.geometries,
        textures: perf.textures,
        heapMB: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null,
      };
    });
  };
  const rows: Record<string, unknown> = {};
  for (const [name, d, c] of [
    ["neither", false, false],
    ["decorations only", true, false],
    ["crowd only", false, true],
    ["both", true, true],
  ] as const)
    rows[name] = await sample(d, c);
  console.log("PROFILE", JSON.stringify(rows));
});

/* ---- Art direction: the festive night sky, beams and lights -------------- */

const ART_VIEWS = [
  ["square", "view", 0, 0, undefined],
  ["overview", "view", 0, 0, 80],
  ["sky", "camera", [0, 5, 74], [0, 38, -100]],
  ["panorama", "camera", [-64, 20, 62], [4, 7, -4]],
  ["beams", "camera", [0, 10, 84], [0, 30, -20]],
] as const;

for (const { stage, level } of STAGES_FOR_CROWD.filter((s) => s.stage >= 3))
  test(`the festive night sky, beams and lights at stage ${stage}`, async ({
    page,
  }, info) => {
    test.skip(
      !process.env.ART_SHOTS || info.project.name.startsWith("mobile"),
      "set ART_SHOTS=<dir> to capture",
    );
    test.setTimeout(600_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openCrowd(page, stage, level, false, stage, "&hour=22&weather=light");
    await expect
      .poll(async () => (await readDecor(page)).total, { timeout: 120_000 })
      .toBeGreaterThan(0);
    for (const [name, kind, a, b, c] of ART_VIEWS) {
      await page.evaluate(
        ([k, x, y, z]) => {
          const w = window as unknown as {
            __view: (x: number, z: number, d?: number) => void;
            __camera: (f: number[], t: number[]) => void;
          };
          if (k === "view")
            w.__view(x as number, y as number, z as number | undefined);
          else w.__camera(x as number[], y as number[]);
        },
        [kind, a, b, c] as const,
      );
      await page.waitForTimeout(3500);
      await crowdCanvas(page).screenshot({
        path: `${process.env.ART_SHOTS}/art-stage${stage}-${name}.png`,
      });
    }
    // A lantern post and its strands, close, in the dark.
    const post = await page.evaluate(() => {
      const l = (
        window as unknown as {
          __decor: { layout: { posts: { x: number; z: number }[] } };
        }
      ).__decor.layout.posts;
      return l[Math.min(6, l.length - 1)]!;
    });
    await page.evaluate(
      ([x, z]) =>
        (
          window as unknown as {
            __view: (x: number, z: number, d: number) => void;
          }
        ).__view(x as number, z as number, 12),
      [post.x, post.z] as const,
    );
    await page.waitForTimeout(3000);
    await crowdCanvas(page).screenshot({
      path: `${process.env.ART_SHOTS}/art-stage${stage}-lantern.png`,
    });
    expect(errors).toEqual([]);
  });

/* ---- Location markers: Grand Celebration's golden glow ----------------- */

for (const { stage, level } of STAGES_FOR_CROWD.filter((s) => s.stage >= 3))
  test(`the tree's star glow at stage ${stage}: normal and close views`, async ({
    page,
  }, info) => {
    test.skip(
      !process.env.MARKER_SHOTS || info.project.name.startsWith("mobile"),
      "set MARKER_SHOTS=<dir> to capture",
    );
    test.setTimeout(400_000);
    await openCrowd(page, stage, level, false, stage, "&hour=22");
    const marker = page.locator(".fb-3d-hotspot").first();
    await expect(marker).toBeVisible({ timeout: 60_000 });
    const before = await marker.boundingBox();
    for (const [name, distance] of [
      ["normal", undefined],
      ["close", 24],
    ] as const) {
      await page.evaluate(
        (d) =>
          (
            window as unknown as {
              __view: (x: number, z: number, d?: number) => void;
            }
          ).__view(0, 0, d),
        distance,
      );
      await page.waitForTimeout(3000);
      await page.screenshot({
        path: `${process.env.MARKER_SHOTS}/marker-stage${stage}-${name}.png`,
      });
      const box = await marker.boundingBox();
      expect(before).not.toBeNull();
      if (box)
        await page.screenshot({
          path: `${process.env.MARKER_SHOTS}/marker-stage${stage}-${name}-crop.png`,
          clip: {
            x: Math.max(0, box.x - 70),
            y: Math.max(0, box.y - 70),
            width: 200,
            height: 200,
          },
        });
    }
  });

/* ---- In-world branding: the attribution on signs and banners ------------ */

for (const { stage, level } of STAGES_FOR_CROWD)
  test(`the village signs carry the attribution at stage ${stage}`, async ({
    page,
  }, info) => {
    test.skip(
      !process.env.BRAND_SHOTS || info.project.name.startsWith("mobile"),
      "set BRAND_SHOTS=<dir> to capture",
    );
    test.setTimeout(500_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openCrowd(page, stage, level, false, stage, "&hour=14");
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean((window as { __brand?: unknown }).__brand),
          ),
        {
          timeout: 120_000,
        },
      )
      .toBe(true);
    const spots = await page.evaluate(() => {
      const kit = (
        window as unknown as {
          __brand: {
            count: number;
            banners: {
              group: { position: { x: number; z: number }; visible: boolean };
            }[];
          };
        }
      ).__brand;
      const shown = kit.banners.filter((b) => b.group.visible);
      return {
        count: kit.count,
        banners: kit.banners.length,
        first: shown[0]?.group.position ?? null,
      };
    });
    console.log(`BRAND stage ${stage}`, JSON.stringify(spots));
    const dir = process.env.BRAND_SHOTS!;
    const look = async (name: string, from: number[], to: number[]) => {
      await page.evaluate(
        ([f, t]) =>
          (
            window as unknown as {
              __camera: (f: number[], t: number[]) => void;
            }
          ).__camera(f!, t!),
        [from, to],
      );
      await page.waitForTimeout(2500);
      await crowdCanvas(page).screenshot({
        path: `${dir}/brand-stage${stage}-${name}.png`,
      });
    };
    await look("gateway-south", [0, 4.5, 38], [0, 5.5, 21.5]);
    const at = await page.evaluate(() => {
      const kit = (
        window as unknown as {
          __brand: {
            group: {
              children: {
                name: string;
                position: { x: number; z: number };
                rotation: { y: number };
              }[];
            };
            banners: { group: { position: { x: number; z: number } } }[];
          };
        }
      ).__brand;
      const kids = kit.group.children;
      return {
        gate: kids[0]!.position,
        squares: kids
          .slice(1, 4)
          .map((c) => ({ x: c.position.x, z: c.position.z })),
        stage: (
          kids.find((c) => c.name === "festival-stage") ??
          kids[kids.length - 1]!
        ).position,
        hasStage: kids.some((c) => c.name === "festival-stage"),
        flag: kit.banners[kit.banners.length - 1]!.group.position,
        street: kit.banners[0]!.group.position,
      };
    });
    console.log(`BRAND stage ${stage} hasStage`, at.hasStage);
    const toward = (p: { x: number; z: number }, k: number, y: number) =>
      [p.x * k, y, p.z * k] as number[];
    await look("square-banner", toward(at.squares[0]!, 0.5, 3.6), [
      at.squares[0]!.x,
      3.4,
      at.squares[0]!.z,
    ]);
    await look("tree-banner", toward(at.squares[1]!, 0.5, 3.6), [
      at.squares[1]!.x,
      3.2,
      at.squares[1]!.z,
    ]);
    {
      const len = Math.hypot(at.stage.x, at.stage.z) || 1;
      const [nx, nz] = [-at.stage.x / len, -at.stage.z / len];
      await look(
        "stage",
        [at.stage.x + nx * 11, 4.2, at.stage.z + nz * 11],
        [at.stage.x - nx * 3.5, 3.4, at.stage.z - nz * 3.5],
      );
    }
    await look(
      "flags",
      [at.flag.x + 6, 4, at.flag.z + 7],
      [at.flag.x, 3.1, at.flag.z],
    );
    await look(
      "street-banner",
      [at.street.x + 5, 3.6, at.street.z + 6],
      [at.street.x, 2.8, at.street.z],
    );
    await look("village", [-30, 24, 52], [0, 4, 10]);
    expect(errors).toEqual([]);
  });

for (const { stage, level, first } of [
  { stage: 1, level: 12, first: "frost-waltz.mp3" },
  { stage: 2, level: 19, first: "jingle-bells-bright.mp3" },
  { stage: 3, level: 28, first: "deck-the-halls.mp3" },
  { stage: 4, level: 38, first: "we-wish-you-a-merry-christmas.mp3" },
])
  test(`the village plays the music of stage ${stage}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name.startsWith("mobile"), "desktop is enough");
    test.setTimeout(240_000);
    const asked: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith(".mp3"))
        asked.push(request.url().split("/").pop()!);
    });
    // A device that has played before starts straight on its stage's music.
    await page.addInitScript(
      (remembered) =>
        window.localStorage.setItem("frostbound.music.stage", remembered),
      String(stage),
    );
    await openCrowd(page, stage, level);
    // Browsers only let music start after the player has done something.
    await page.keyboard.press("Shift");
    await expect
      .poll(() => asked.includes(first), { timeout: 30_000 })
      .toBe(true);
    expect(asked[0]).toBe(first);
  });

test("every piece of music is served as audio", async ({ request }) => {
  for (const file of [
    "frost-waltz",
    "oh-christmas-tree",
    "winter-chimes",
    "jingle-bells-bright",
    "nouvelle-noel",
    "frost-waltz-alternate",
    "deck-the-halls",
    "christmas-rap",
    "jingle-bells",
    "up-on-a-housetop",
    "we-wish-you-a-merry-christmas",
    "dance-of-the-sugar-plum-fairies",
    "divertimento-k131",
  ]) {
    const reply = await request.get(`/assets/audio/christmas/${file}.mp3`);
    expect(reply.status(), file).toBe(200);
    expect(reply.headers()["content-type"], file).toContain("audio");
  }
});

test("a first visit to a late stage crossfades into that stage's music", async ({
  page,
}, info) => {
  test.skip(info.project.name.startsWith("mobile"), "desktop is enough");
  test.setTimeout(240_000);
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith(".mp3"))
      asked.push(request.url().split("/").pop()!);
  });
  await openCrowd(page, 3, 28);
  await page.keyboard.press("Shift");
  await expect
    .poll(() => asked.includes("deck-the-halls.mp3"), { timeout: 30_000 })
    .toBe(true);
  expect(
    await page.evaluate(() => localStorage.getItem("frostbound.music.stage")),
  ).toBe("3");
});

/* ---- Player ID, ground ring and opening camera ---------------------------- */

type CameraState = {
  distance: number;
  azimuth: number;
  screen: [number, number];
  player: [number, number, number];
};
const cameraState = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __cameraState?: () => unknown }).__cameraState?.(),
  ) as Promise<CameraState | undefined>;
const ringState = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __ringState?: unknown }).__ringState,
  ) as Promise<{ level: number; moving: boolean; above: number } | undefined>;

test("the account menu shows the public Player ID between Graphics and Sign out, and copies it", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await enterVillage(page);
  await page.locator(".fb-3d-player-menu > summary").click();
  const panel = page.locator(".fb-3d-player-menu__panel");
  const id = panel.getByRole("group", { name: "Player ID" });
  await expect(id).toBeVisible();
  await expect(id.locator("code")).toHaveText("student_e2e");
  // Read-only: nothing in it can be typed into.
  await expect(id.locator("input, textarea")).toHaveCount(0);
  // Order: Graphics, then Player ID, then Sign out.
  const order = await panel.evaluate((element) =>
    [...element.children].map((child) =>
      child.textContent?.includes("Graphics")
        ? "graphics"
        : child.getAttribute("aria-label") === "Player ID"
          ? "id"
          : child.textContent?.trim() === "Sign out"
            ? "signout"
            : "other",
    ),
  );
  expect(order).toEqual(["graphics", "id", "signout"]);

  await id.getByRole("button", { name: "Copy Player ID" }).click();
  await expect(id.getByRole("status")).toHaveText("Copied!");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "student_e2e",
  );
  // The confirmation is brief.
  await expect(id.getByRole("status")).toHaveText("", { timeout: 15_000 });
  // The menu holds the public id only: no sign-in account id.
  const text = (await panel.textContent()) ?? "";
  expect(text).not.toMatch(/auth|uid|firebase|wallet|0x[0-9a-f]{6}/i);
  // Nothing falls off the screen, on any size.
  const box = await panel.boundingBox();
  const view = page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(view.width + 1);
});

for (const { stage, level } of STAGES_FOR_CROWD)
  test(`stage ${stage}: the camera holds one fixed distance on the player, and the ring marks their feet`, async ({
    page,
  }) => {
    test.setTimeout(400_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openCrowd(page, stage, level);
    const view = page.viewportSize()!;
    const finalDistance = 6.2;

    // From the first frame the camera is at the reference distance and stays
    // there: no entry shot, no automatic zoom.
    await expect
      .poll(async () => (await cameraState(page))?.distance ?? 0, {
        timeout: 90_000,
      })
      .toBeGreaterThan(0);
    const first = (await cameraState(page))!;
    expect(first.distance).toBeGreaterThan(finalDistance - 0.1);
    expect(first.distance).toBeLessThan(finalDistance + 0.1);
    await page.waitForTimeout(3_000);
    const settled = (await cameraState(page))!;
    expect(settled.distance).toBeCloseTo(first.distance, 2);
    // The player is near the middle of the screen, not a speck at the edge.
    expect(Math.abs(settled.screen[0])).toBeLessThan(0.15);
    expect(Math.abs(settled.screen[1])).toBeLessThan(0.4);
    expect(settled.player.every(Number.isFinite)).toBe(true);

    // The ring sits on the ground at rest, glowing gently.
    await expect
      .poll(async () => (await ringState(page))?.level ?? 0, {
        timeout: 60_000,
      })
      .toBeGreaterThan(0.3);
    const still = (await ringState(page))!;
    expect(still.moving).toBe(false);
    expect(still.level).toBeLessThan(0.55);
    expect(still.above).toBeGreaterThan(0.01);
    expect(still.above).toBeLessThan(0.2);

    if (process.env.FRAME_SHOTS)
      await page.screenshot({
        path: `${process.env.FRAME_SHOTS}/frame-stage${stage}-${test.info().project.name}.png`,
      });
    if (view.width > 600 && stage === 1) {
      // Walking: the ring brightens and keeps with the player; the camera
      // follows; it settles again after.
      const before = (await cameraState(page))!;
      await page.getByLabel("Village exploration controls").focus();
      await page.keyboard.down("w");
      await expect
        .poll(async () => (await ringState(page))?.moving, { timeout: 60_000 })
        .toBe(true);
      await expect
        .poll(async () => (await ringState(page))?.level ?? 0, {
          timeout: 60_000,
        })
        .toBeGreaterThan(0.8);
      const walking = (await ringState(page))!;
      expect(walking.above).toBeGreaterThan(0.01);
      expect(walking.above).toBeLessThan(0.2);
      await page.keyboard.up("w");
      const after = (await cameraState(page))!;
      expect(
        Math.hypot(
          after.player[0] - before.player[0],
          after.player[2] - before.player[2],
        ),
      ).toBeGreaterThan(0.2);
      await expect
        .poll(async () => (await ringState(page))?.level ?? 1, {
          timeout: 90_000,
        })
        .toBeLessThan(0.55);
      // The player is still in view after walking.
      const end = (await cameraState(page))!;
      expect(Math.abs(end.screen[0])).toBeLessThan(0.3);
      // Walking never changed the zoom.
      expect(end.distance).toBeCloseTo(before.distance, 2);
    }

    // The camera still answers the player: zoom and turn.
    const canvas = page.locator(".fb-3d-world canvas");
    const box = (await canvas.boundingBox())!;
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const start = (await cameraState(page))!;
    await page.mouse.move(centre.x, centre.y);
    // Each notch is a few percent, so a few notches.
    for (let notch = 0; notch < 8; notch++) await page.mouse.wheel(0, -400);
    await expect
      .poll(async () => (await cameraState(page))!.distance, {
        timeout: 60_000,
      })
      .toBeLessThan(start.distance - 1);
    const zoomed = (await cameraState(page))!;
    await page.mouse.down();
    await page.mouse.move(centre.x + 160, centre.y, { steps: 8 });
    await page.mouse.up();
    await expect
      .poll(async () => (await cameraState(page))!.azimuth, {
        timeout: 60_000,
      })
      .not.toBeCloseTo(zoomed.azimuth, 1);
    expect(errors).toEqual([]);
  });

/* ---- Performance probe: run with PERF_BASELINE=<output dir> --------------- */

// Software-rendered Chromium: these numbers compare builds with each other.
// They are not GPU frame rates.
if (process.env.PERF_BASELINE)
  for (const { stage, level } of STAGES_FOR_CROWD)
    test(`perf probe: stage ${stage}`, async ({ page }, info) => {
      test.setTimeout(400_000);
      const started = Date.now();
      await openCrowd(page, stage, level);
      await expect
        .poll(
          async () =>
            page.evaluate(
              () =>
                typeof (window as { __fbPerf?: unknown }).__fbPerf ===
                "function",
            ),
          { timeout: 120_000 },
        )
        .toBe(true);
      const loadMs = Date.now() - started;
      await page.waitForTimeout(20_000); // let the crowd and decor settle
      const reading = await page.evaluate(async () => {
        const w = window as unknown as {
          __fbPerf: () => Record<string, unknown> & {
            calls: number;
            triangles: number;
          };
        };
        const frames: number[] = [];
        let last = performance.now();
        const end = last + 12_000;
        await new Promise<void>((done) => {
          const tick = (now: number) => {
            frames.push(now - last);
            last = now;
            if (now < end) requestAnimationFrame(tick);
            else done();
          };
          requestAnimationFrame(tick);
        });
        const sorted = [...frames].sort((a, b) => a - b);
        const at = (q: number) =>
          Math.round(sorted[Math.floor(sorted.length * q)]!);
        const mem = (
          performance as unknown as { memory?: { usedJSHeapSize: number } }
        ).memory;
        const resources = performance.getEntriesByType(
          "resource",
        ) as PerformanceResourceTiming[];
        const canvas = document.querySelector(
          ".fb-3d-world canvas",
        ) as HTMLCanvasElement;
        return {
          frames: frames.length,
          frameMs: { p50: at(0.5), p95: at(0.95), max: at(0.999) },
          perf: w.__fbPerf(),
          heapMB: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null,
          requests: resources.length,
          transferKB: Math.round(
            resources.reduce((n, r) => n + (r.transferSize || 0), 0) / 1024,
          ),
          decodedKB: Math.round(
            resources.reduce((n, r) => n + (r.decodedBodySize || 0), 0) / 1024,
          ),
          canvas: [canvas.width, canvas.height],
          dpr: window.devicePixelRatio,
        };
      });
      const out = { project: info.project.name, stage, loadMs, ...reading };
      console.log("PERFPROBE", JSON.stringify(out));
      const { writeFileSync, mkdirSync } = await import("node:fs");
      mkdirSync(process.env.PERF_BASELINE!, { recursive: true });
      writeFileSync(
        `${process.env.PERF_BASELINE}/stage${stage}-${info.project.name}.json`,
        JSON.stringify(out, null, 1),
      );
    });

// ---- Winter village loading screen ------------------------------------
test.describe("winter village loading screen", () => {
  const glbRequests = (page: Page) => {
    const seen = new Map<string, number>();
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (/\.(glb|bin)$/.test(url.pathname))
        seen.set(url.pathname, (seen.get(url.pathname) ?? 0) + 1);
    });
    return seen;
  };

  test("sign-in goes straight to the artwork and holds it until the village is ready, with no repeated downloads", async ({
    page,
  }) => {
    const downloads = glbRequests(page);
    await mockServices(page);
    // A slow connection for one critical model: the screen must outlast it.
    let released = false;
    await page.route("**/suburban-resident.glb", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3500));
      released = true;
      await route.continue();
    });
    await page.goto("/e2e/harness.html?path=%2F&mode=sign-in");
    await page.getByRole("button", { name: /continue with google/i }).click();

    const loading = page.getByTestId("winter-loading");
    await expect(loading).toBeVisible();
    const art = loading.locator("img.fb-loading__art");
    await expect(art).toHaveAttribute(
      "src",
      /assets\/loading\/Frostbound%20Winter%20Village%20Festival\.webp$/,
    );
    await expect
      .poll(() => art.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(1000);
    // Covers the viewport, never stretched.
    const fit = await art.evaluate((img) => {
      const box = img.getBoundingClientRect();
      return {
        objectFit: getComputedStyle(img).objectFit,
        width: box.width,
        height: box.height,
        vw: innerWidth,
        vh: innerHeight,
      };
    });
    expect(fit.objectFit).toBe("cover");
    expect(fit.width).toBe(fit.vw);
    expect(fit.height).toBe(fit.vh);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);

    // Still up, and the village still not on screen, while a model is slow.
    await page.waitForTimeout(1500);
    expect(released).toBe(false);
    await expect(loading).toBeVisible();
    await expect(page.locator(".fb-3d-world")).toHaveCount(0);
    await expect(page.getByRole("progressbar")).toBeVisible();

    await expect(
      page.getByRole("heading", { name: "Winter Village" }),
    ).toBeVisible({
      timeout: 60_000,
    });
    expect(released).toBe(true);
    await expect(page.locator(".fb-3d-world canvas")).toBeAttached();
    await expect(loading).toHaveCount(0, { timeout: 5000 });

    // Every model and avatar file came down exactly once.
    const repeated = [...downloads].filter(([, count]) => count > 1);
    expect(repeated).toEqual([]);
    expect(downloads.size).toBeGreaterThan(10);
  });

  test("a failed critical model shows retry, and retrying enters the village", async ({
    page,
  }) => {
    await mockServices(page);
    let failures = 0;
    await page.route("**/front-yard-fir-tree.glb", async (route) => {
      if (failures++ === 0) return route.abort("connectionreset");
      return route.continue();
    });
    await page.goto("/e2e/harness.html?path=%2F");
    const alert = page
      .getByRole("alert")
      .filter({ hasText: "could not finish" });
    await expect(alert).toBeVisible({ timeout: 60_000 });
    await expect(alert).toContainText("Christmas decorations");
    await expect(page.locator(".fb-3d-world")).toHaveCount(0);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(
      page.getByRole("heading", { name: "Winter Village" }),
    ).toBeVisible({
      timeout: 60_000,
    });
    expect(failures).toBeGreaterThanOrEqual(2);
  });

  test("ordinary navigation after entry does not bring the loading screen back", async ({
    page,
  }) => {
    // Entering takes 9-11 s under software rendering on a busy machine, with
    // or without the loading gate, so this test waits longer than the helper.
    await mockServices(page);
    await page.goto("/e2e/harness.html?path=%2F");
    await expect(
      page.getByRole("heading", { name: "Winter Village" }),
    ).toBeVisible({ timeout: 60_000 });
    // The 650 ms fade runs on a timer, which a software-rendered page that is
    // busy compiling shaders can hold up for several seconds (seen once in
    // four runs). What matters here is that it ends and stays ended.
    await expect(page.getByTestId("winter-loading")).toHaveCount(0, {
      timeout: 20_000,
    });
    await page.evaluate(() => {
      history.pushState(null, "", "/inventory");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    await page.waitForTimeout(500);
    await expect(page.getByTestId("winter-loading")).toHaveCount(0);
  });
});

// ---- Sign-in and sign-out transitions ----------------------------------
test.describe("sign-in and sign-out transitions", () => {
  const VILLAGE = { timeout: 60_000 };
  async function openVillage(page: Page, query: string) {
    await page.goto(`/e2e/harness.html?path=%2F&${query}`);
  }
  async function signOutFromVillage(page: Page) {
    const menu = page.locator(".fb-3d-player-menu");
    if (!(await menu.evaluate((el) => el.hasAttribute("open"))))
      await menu.locator("> summary").click();
    await page
      .locator(".fb-3d-player-menu__panel")
      .getByRole("button", { name: "Sign out" })
      .click();
  }
  /** Lets a test see who each API request was for. */
  async function recordTokens(page: Page) {
    const tokens: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/v1/")) {
        const auth = request.headers()["authorization"];
        if (auth) tokens.push(auth.replace("Bearer ", ""));
      }
    });
    return tokens;
  }

  test("sign-out shows the artwork with a goodbye, then the sign-in screen with nothing left over", async ({
    page,
  }) => {
    await mockServices(page);
    await openVillage(page, "mode=student&signout=hold");
    await expect(
      page.getByRole("heading", { name: "Winter Village" }),
    ).toBeVisible(VILLAGE);
    await signOutFromVillage(page);

    const leaving = page.getByTestId("winter-loading");
    await expect(leaving).toBeVisible();
    await expect(leaving).toHaveAttribute("data-mode", "signOut");
    await expect(leaving).toContainText(
      /putting the village to sleep|see you next time/i,
    );
    // The village is already gone: nothing of the player's is on screen.
    await expect(page.locator(".fb-3d-world")).toHaveCount(0);
    await expect(page.getByRole("progressbar")).toBeVisible();
    // Firebase has not confirmed yet, so the sign-in screen must not show.
    await expect(
      page.getByRole("button", { name: /continue with google/i }),
    ).toHaveCount(0);
    await page.evaluate(() =>
      (
        window as unknown as { __releaseSignOut: () => void }
      ).__releaseSignOut(),
    );

    await expect(
      page.getByRole("button", { name: /continue with google/i }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("winter-loading")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("Winter Student");
    await expect(page.locator("canvas")).toHaveCount(0);
  });

  test("a refused sign-out leaves the player signed in, with a way to retry or go back", async ({
    page,
  }) => {
    await mockServices(page);
    await openVillage(page, "mode=student&signout=fail");
    await expect(
      page.getByRole("heading", { name: "Winter Village" }),
    ).toBeVisible(VILLAGE);
    await signOutFromVillage(page);
    const alert = page
      .getByRole("alert")
      .filter({ hasText: "couldn't sign you out" });
    await expect(alert).toBeVisible();
    // Never presented as signed out.
    await expect(
      page.getByRole("button", { name: /continue with google/i }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Back to the village" }).click();
    await expect(
      page.getByRole("heading", { name: "Winter Village" }),
    ).toBeVisible(VILLAGE);
    // Trying again works now.
    await signOutFromVillage(page);
    await expect(
      page.getByRole("button", { name: /continue with google/i }),
    ).toBeVisible({
      timeout: 15_000,
    });
  });

  test("a failed sign-out can be retried from the same screen", async ({
    page,
  }) => {
    await mockServices(page);
    await openVillage(page, "mode=student&signout=fail");
    await expect(
      page.getByRole("heading", { name: "Winter Village" }),
    ).toBeVisible(VILLAGE);
    await signOutFromVillage(page);
    await expect(page.getByRole("alert")).toContainText(
      "couldn't sign you out",
    );
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(
      page.getByRole("button", { name: /continue with google/i }),
    ).toBeVisible({
      timeout: 15_000,
    });
  });

  test("a second account after sign-out sees only its own session", async ({
    page,
  }) => {
    await mockServices(page);
    const tokens = await recordTokens(page);
    // The second player is a returning one too: no welcome tour in the way.
    await page.addInitScript(() =>
      localStorage.setItem("frostbound.frosty.v1.second_e2e", "completed"),
    );
    await page.addInitScript(
      (version) =>
        localStorage.setItem("frostbound.frosty.news.v1.second_e2e", version),
      WHATS_NEW.version,
    );
    await page.addInitScript(() =>
      localStorage.setItem("frostbound.village.stage.seen.v1.second_e2e", "4"),
    );
    // The second account answers as a different player.
    await page.route("**/v1/me", async (route) => {
      const second = route
        .request()
        .headers()
        ["authorization"]?.includes("second");
      await route.fulfill({
        status: 200,
        json: {
          data: {
            player: {
              id: second ? "second_e2e" : "student_e2e",
              displayName: second ? "Second Player" : "Winter Student",
              avatarId: "avatar_01",
              eligibilityStatus: "eligible",
              accountStatus: "active",
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
            onboardingComplete: true,
          },
          requestId: "req",
        },
      });
    });
    await openVillage(page, "mode=sign-in");
    await page.getByRole("button", { name: /continue with google/i }).click();
    await expect(
      page.getByRole("heading", { name: "Winter Village" }),
    ).toBeVisible(VILLAGE);
    await page.locator(".fb-3d-player-menu > summary").click();
    await expect(
      page
        .locator(".fb-3d-player-menu__panel")
        .getByRole("group", { name: "Player ID" })
        .locator("code"),
    ).toHaveText("student_e2e");
    const firstCount = tokens.length;
    await signOutFromVillage(page);
    await expect(
      page.getByRole("button", { name: /continue with google/i }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: /continue with google/i }).click();
    await expect(
      page.getByRole("heading", { name: "Winter Village" }),
    ).toBeVisible(VILLAGE);
    await page.locator(".fb-3d-player-menu > summary").click();
    await expect(
      page
        .locator(".fb-3d-player-menu__panel")
        .getByRole("group", { name: "Player ID" })
        .locator("code"),
    ).toHaveText("second_e2e");
    await expect(page.locator("body")).not.toContainText("Winter Student");
    // After the switch, nothing was sent as the first player.
    expect(tokens.slice(firstCount)).not.toContain(
      "frostbound-playwright-student-token",
    );
    expect(tokens.slice(firstCount).length).toBeGreaterThan(0);
  });

  test("refreshing keeps a signed-in player's loading flow, and a signed-out visitor sees sign-in only", async ({
    page,
  }) => {
    await mockServices(page);
    await openVillage(page, "mode=student");
    await expect(
      page.getByRole("heading", { name: "Winter Village" }),
    ).toBeVisible(VILLAGE);
    // A reload of the harness page: its query selects the signed-in player.
    await openVillage(page, "mode=student");
    await expect(page.getByTestId("winter-loading")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Winter Village" }),
    ).toBeVisible(VILLAGE);
    await openVillage(page, "mode=signed-out");
    await expect(
      page.getByRole("button", { name: /continue with google/i }),
    ).toBeVisible();
    await expect(page.getByTestId("winter-loading")).toHaveCount(0);
    await openVillage(page, "mode=signed-out");
    await expect(
      page.getByRole("button", { name: /continue with google/i }),
    ).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Winter Student");
  });
});

// ---- Phones: landscape only, with a virtual joystick ---------------------

const PHONE_UPRIGHT = { width: 390, height: 844 };
const PHONE_SIDEWAYS = { width: 844, height: 390 };

// One protocol session per page: Chrome tracks the touch state inside it.
const touchSessions = new WeakMap<Page, Promise<CDPSession>>();

async function touch(
  page: Page,
  type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
  points: { x: number; y: number; id: number }[],
) {
  if (!touchSessions.has(page))
    touchSessions.set(page, page.context().newCDPSession(page));
  const session = await touchSessions.get(page)!;
  await session.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: type === "touchEnd" || type === "touchCancel" ? [] : points,
  });
}

async function joystickCentre(page: Page) {
  const box = await page.getByLabel("Touch movement control").boundingBox();
  if (!box) throw new Error("The joystick is not on screen");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}

const walking = (page: Page) =>
  page.locator(".fb-3d-world canvas").evaluate((canvas) => ({
    forward: Number((canvas as HTMLCanvasElement).dataset.moveForward ?? 0),
    backward: Number((canvas as HTMLCanvasElement).dataset.moveBackward ?? 0),
    left: Number((canvas as HTMLCanvasElement).dataset.moveLeft ?? 0),
    right: Number((canvas as HTMLCanvasElement).dataset.moveRight ?? 0),
  }));

/** Where a hotspot label is on screen; it moves as the player walks. */
async function hotspotPosition(page: Page) {
  const box = await page
    .locator(".fb-3d-hotspot[data-location-id]")
    .first()
    .boundingBox();
  return box ? { x: box.x, y: box.y } : null;
}

test.describe("phone held upright", () => {
  test.use({ viewport: PHONE_UPRIGHT, isMobile: true, hasTouch: true });

  test("shows the rotate overlay and blocks, clears and pauses play", async ({
    page,
  }) => {
    await enterVillage(page);
    const overlay = page.getByTestId("rotate-device");
    await expect(overlay).toBeVisible();
    await expect(overlay).toContainText("Use landscape mode");
    await expect(page.getByRole("alert")).toContainText("landscape");
    const world = page.locator(".fb-3d-world");
    await expect(world).toHaveAttribute("data-render-paused", "true");
    await expect(world).toHaveAttribute("inert", "");
    await expect(page.getByLabel("Touch movement control")).toHaveCount(0);
    // Keys do nothing while the overlay is up.
    await page.keyboard.down("w");
    await page.waitForTimeout(150);
    expect((await walking(page)).forward).toBe(0);
    await page.keyboard.up("w");
  });

  test("rotating restores play, rotating back pauses it, and it resumes again", async ({
    page,
  }) => {
    await enterVillage(page);
    await expect(page.getByTestId("rotate-device")).toBeVisible();

    await page.setViewportSize(PHONE_SIDEWAYS);
    await expect(page.getByTestId("rotate-device")).toHaveCount(0);
    await expect(page.locator(".fb-3d-world")).not.toHaveAttribute(
      "data-render-paused",
      "true",
    );
    await expect(page.getByLabel("Touch movement control")).toBeVisible();

    await page.setViewportSize(PHONE_UPRIGHT);
    await expect(page.getByTestId("rotate-device")).toBeVisible();
    await expect(page.getByLabel("Touch movement control")).toHaveCount(0);

    // Back to landscape: the scene renders again, so walking moves the world.
    await page.setViewportSize(PHONE_SIDEWAYS);
    await expect(page.getByTestId("rotate-device")).toHaveCount(0);
    const before = await hotspotPosition(page);
    const { x, y } = await joystickCentre(page);
    await touch(page, "touchStart", [{ x, y, id: 0 }]);
    await touch(page, "touchMove", [{ x, y: y - 40, id: 0 }]);
    await expect
      .poll(
        async () => {
          const now = await hotspotPosition(page);
          return Boolean(
            before && now && Math.hypot(now.x - before.x, now.y - before.y) > 1,
          );
        },
        { timeout: 45_000 },
      )
      .toBe(true);
    await touch(page, "touchEnd", []);
  });

  test("drops a held direction when the phone is turned upright", async ({
    page,
  }) => {
    await enterVillage(page);
    await page.setViewportSize(PHONE_SIDEWAYS);
    const { x, y } = await joystickCentre(page);
    await touch(page, "touchStart", [{ x, y, id: 0 }]);
    await touch(page, "touchMove", [{ x, y: y - 40, id: 0 }]);
    await expect
      .poll(async () => (await walking(page)).forward)
      .toBeGreaterThan(0);
    await page.setViewportSize(PHONE_UPRIGHT);
    await expect(page.getByTestId("rotate-device")).toBeVisible();
    await expect.poll(async () => (await walking(page)).forward).toBe(0);
    await touch(page, "touchEnd", []);
  });
});

test.describe("phone held sideways", () => {
  test.use({ viewport: PHONE_SIDEWAYS, isMobile: true, hasTouch: true });

  test("the joystick drives movement, normalises diagonals and recentres", async ({
    page,
  }) => {
    await enterVillage(page);
    await expect(page.getByTestId("rotate-device")).toHaveCount(0);
    const { x, y } = await joystickCentre(page);

    // Straight ahead.
    await touch(page, "touchStart", [{ x, y, id: 0 }]);
    await touch(page, "touchMove", [{ x, y: y - 60, id: 0 }]);
    await expect
      .poll(async () => (await walking(page)).forward)
      .toBeCloseTo(1, 1);

    // Far up-right: a diagonal is no stronger than a straight push.
    await touch(page, "touchMove", [{ x: x + 70, y: y - 70, id: 0 }]);
    await expect
      .poll(async () => (await walking(page)).right)
      .toBeGreaterThan(0.5);
    const diagonal = await walking(page);
    expect(Math.hypot(diagonal.forward, diagonal.right)).toBeLessThanOrEqual(
      1.02,
    );
    expect(Math.hypot(diagonal.forward, diagonal.right)).toBeGreaterThan(0.95);

    // Backward and left work too (they once read as zero).
    await touch(page, "touchMove", [{ x, y: y + 60, id: 0 }]);
    await expect
      .poll(async () => (await walking(page)).backward)
      .toBeCloseTo(1, 1);
    expect((await walking(page)).forward).toBe(0);
    await touch(page, "touchMove", [{ x: x - 60, y, id: 0 }]);
    await expect.poll(async () => (await walking(page)).left).toBeCloseTo(1, 1);
    expect((await walking(page)).right).toBe(0);
    await touch(page, "touchMove", [{ x: x + 70, y: y - 70, id: 0 }]);
    await expect
      .poll(async () => (await walking(page)).right)
      .toBeGreaterThan(0.5);

    // The thumb follows the finger, then returns to the centre on release.
    const thumb = page.locator(".fb-3d-joystick__thumb");
    await expect(thumb).not.toHaveCSS("transform", "none");
    await touch(page, "touchEnd", []);
    await expect.poll(async () => (await walking(page)).forward).toBe(0);
    expect((await walking(page)).right).toBe(0);
    await expect(thumb).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
  });

  test("ignores a second finger and recentres when the touch is cancelled", async ({
    page,
  }) => {
    await enterVillage(page);
    const { x, y } = await joystickCentre(page);
    await touch(page, "touchStart", [{ x, y, id: 0 }]);
    await touch(page, "touchMove", [{ x, y: y - 50, id: 0 }]);
    await expect
      .poll(async () => (await walking(page)).forward)
      .toBeGreaterThan(0.8);

    // A second finger elsewhere does not take over or disturb the stick.
    await touch(page, "touchStart", [
      { x, y: y - 50, id: 0 },
      { x: 600, y: 200, id: 1 },
    ]);
    await touch(page, "touchMove", [
      { x, y: y - 50, id: 0 },
      { x: 640, y: 160, id: 1 },
    ]);
    expect((await walking(page)).forward).toBeGreaterThan(0.8);
    expect((await walking(page)).right).toBe(0);

    // An interruption (call, system gesture) must not leave the player walking.
    await touch(page, "touchCancel", []);
    await expect.poll(async () => (await walking(page)).forward).toBe(0);
  });

  test("recentres when the window loses focus mid-drag", async ({ page }) => {
    await enterVillage(page);
    const { x, y } = await joystickCentre(page);
    await touch(page, "touchStart", [{ x, y, id: 0 }]);
    await touch(page, "touchMove", [{ x: x - 50, y, id: 0 }]);
    await expect
      .poll(async () => (await walking(page)).left)
      .toBeGreaterThan(0);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await expect.poll(async () => (await walking(page)).left).toBe(0);
    await touch(page, "touchEnd", []);
  });

  test("a stick touch does not click the scene or move the camera", async ({
    page,
  }) => {
    await enterVillage(page);
    const { x, y } = await joystickCentre(page);
    const clicks: string[] = [];
    await page.exposeFunction("recordClick", (target: string) =>
      clicks.push(target),
    );
    await page.evaluate(() =>
      document
        .querySelector(".fb-3d-world")!
        .addEventListener("click", (event) =>
          (
            window as unknown as { recordClick: (t: string) => void }
          ).recordClick((event.target as HTMLElement).className),
        ),
    );
    await touch(page, "touchStart", [{ x, y, id: 0 }]);
    await touch(page, "touchMove", [{ x: x + 40, y, id: 0 }]);
    await touch(page, "touchEnd", []);
    await page.waitForTimeout(150);
    expect(clicks).toEqual([]);
  });
});

test.describe("landscape phone sizes", () => {
  test.use({ isMobile: true, hasTouch: true });
  for (const size of [
    { width: 667, height: 375 },
    { width: 844, height: 390 },
    { width: 932, height: 430 },
  ]) {
    test(`${size.width} x ${size.height}: joystick is on screen, bottom-left and clear of the HUD`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await enterVillage(page);
      await expect(page.getByTestId("rotate-device")).toHaveCount(0);
      const stick = await page
        .getByLabel("Touch movement control")
        .boundingBox();
      expect(stick).not.toBeNull();
      const { x, y, width, height } = stick!;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(size.width);
      expect(y + height).toBeLessThanOrEqual(size.height);
      expect(x + width / 2).toBeLessThan(size.width * 0.4);
      expect(y + height / 2).toBeGreaterThan(size.height * 0.55);
      const overlaps = (a: DOMRect | null, b: typeof stick) =>
        Boolean(
          a &&
          b &&
          a.left < b.x + b.width &&
          a.right > b.x &&
          a.top < b.y + b.height &&
          a.bottom > b.y,
        );
      for (const selector of [
        '[aria-label="Your village account"]',
        ".fb-3d-help summary",
      ]) {
        const rect = await page
          .locator(selector)
          .first()
          .evaluate((el) => el.getBoundingClientRect().toJSON());
        expect(overlaps(rect as DOMRect, stick), selector).toBe(false);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("tablets and desktops are unaffected", () => {
  test("a tablet in either orientation has no overlay and no joystick", async ({
    browser,
  }) => {
    for (const viewport of [
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
    ]) {
      const context = await browser.newContext({
        viewport,
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      await enterVillage(page);
      await expect(page.getByTestId("rotate-device")).toHaveCount(0);
      await expect(page.getByLabel("Touch movement control")).toHaveCount(0);
      await expect(page.locator(".fb-3d-world")).not.toHaveAttribute(
        "data-render-paused",
        "true",
      );
      await context.close();
    }
  });

  test("a desktop keeps keyboard walking, without overlay or joystick", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    const page = await context.newPage();
    await enterVillage(page);
    await expect(page.getByTestId("rotate-device")).toHaveCount(0);
    await expect(page.getByLabel("Touch movement control")).toHaveCount(0);
    await page.getByLabel("Village exploration controls").focus();
    await page.keyboard.down("w");
    await expect.poll(async () => (await walking(page)).forward).toBe(1);
    await page.keyboard.up("w");
    await expect.poll(async () => (await walking(page)).forward).toBe(0);
    await context.close();
  });
});

// ---- Landscape phones: every menu and panel fits and stays reachable -------

const PHONE_SIZES = [
  { width: 667, height: 375 },
  { width: 844, height: 390 },
  { width: 932, height: 430 },
] as const;

/** What is wrong with the screen right now (empty when nothing is). */
async function uiProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const shown = (element: Element) => {
      const box = element.getBoundingClientRect();
      return (
        box.width > 2 &&
        box.height > 2 &&
        element.checkVisibility({
          visibilityProperty: true,
          opacityProperty: true,
        })
      );
    };
    const rect = (element: Element) => element.getBoundingClientRect();
    const name = (element: Element) =>
      `${element.tagName.toLowerCase()}.${String((element as HTMLElement).className).split(" ")[0] ?? ""}`;
    const inside = (b: DOMRect) =>
      b.left >= -1 && b.top >= -1 && b.right <= W + 1 && b.bottom <= H + 1;
    const hit = (a: DOMRect, b: DOMRect) =>
      a.left < b.right - 1 &&
      a.right > b.left + 1 &&
      a.top < b.bottom - 1 &&
      a.bottom > b.top + 1;
    const problems: string[] = [];
    const containers = [
      ...document.querySelectorAll(
        ".fb-surface, .fb-3d-feature-nav, .fb-3d-player-menu__panel, .fb-fd, .fb-pastime__panel, .fb-wardrobe, [role='dialog']",
      ),
    ].filter(shown);
    for (const container of containers) {
      const box = rect(container);
      if (!inside(box))
        problems.push(
          `${name(container)} outside the screen [${[box.left, box.top, box.right, box.bottom].map(Math.round)}]`,
        );
    }
    for (const close of document.querySelectorAll(
      ".fb-surface__close, [aria-label^='Close']",
    ))
      if (shown(close) && !inside(rect(close)))
        problems.push(`${name(close)} (close) is off the screen`);
    const small = [
      ...document.querySelectorAll("button, summary, [role='button']"),
    ].filter(
      (element) =>
        shown(element) &&
        inside(rect(element)) &&
        Math.min(rect(element).width, rect(element).height) < 30,
    );
    for (const element of small.slice(0, 4))
      problems.push(
        `${name(element)} is only ${Math.round(rect(element).width)}x${Math.round(rect(element).height)}`,
      );
    const hudHeights = [
      ...document.querySelectorAll(
        ".fb-3d-hud__tools .fb-3d-gameplay-tools > *, .fb-3d-hud__tools summary",
      ),
    ]
      .filter(
        (element) => shown(element) && !element.closest(".fb-3d-feature-nav"),
      )
      .map((element) => Math.round(rect(element).height));
    if (
      hudHeights.length > 2 &&
      Math.max(...hudHeights) - Math.min(...hudHeights) > 2
    )
      problems.push(
        `HUD controls differ in height (${[...new Set(hudHeights)].join(", ")})`,
      );
    for (const card of document.querySelectorAll(".fb-fd")) {
      const sheet = card.querySelector(".fb-fd__sheet");
      const text = card.querySelector(".fb-fd__text");
      if (!sheet || !text || !shown(card)) continue;
      const rod = (which: "::before" | "::after") => {
        const style = getComputedStyle(sheet, which);
        return (
          parseFloat(style.height) +
          parseFloat(which === "::before" ? style.top : style.bottom)
        );
      };
      const s = rect(sheet);
      const x = rect(text);
      if (x.top < s.top + rod("::before") - 1)
        problems.push("a dialogue's content sits under its top rod");
      if (x.bottom > s.bottom - rod("::after") + 1)
        problems.push("a dialogue's content sits under its bottom rod");
      if (text.scrollWidth > text.clientWidth + 1)
        problems.push("a dialogue scrolls sideways");
    }
    const tools = document.querySelector(".fb-3d-hud__tools");
    const banner = document.querySelector(".fb-banner");
    if (tools && shown(tools)) {
      const t = rect(tools);
      const right = W - t.right;
      if (right < 2 || right > 14)
        problems.push(
          `HUD tools are ${Math.round(right)}px from the right edge`,
        );
      if (banner && shown(banner) && t.top - rect(banner).bottom > 10)
        problems.push("HUD tools sit too far below the banner");
    }
    for (const room of document.querySelectorAll(".fb-wardrobe")) {
      if (!shown(room)) continue;
      const frame = rect(room);
      for (const child of room.querySelectorAll("*")) {
        const box = rect(child);
        if (
          box.width > 0 &&
          !child.closest(".fb-wardrobe__body, .fb-wardrobe__tabs") &&
          (box.right > frame.right + 1 || box.left < frame.left - 1)
        ) {
          problems.push(
            `the dressing room: ${name(child)} spills out sideways`,
          );
          break;
        }
      }
    }
    const stage = document.querySelector(".fb-progress");
    if (stage && shown(stage) && rect(stage).height > H * 0.3)
      problems.push(
        `the stage card is ${Math.round(rect(stage).height)}px tall`,
      );
    if (document.documentElement.scrollWidth > W + 1)
      problems.push("the page scrolls sideways");
    const world = document.querySelector<HTMLElement>(".fb-3d-world");
    if (world && world.scrollTop > 0) problems.push("the world is scrolled");
    const keepClear: [string, Element | null][] = [
      ["joystick", document.querySelector(".fb-3d-joystick")],
      ["Frosty launcher", document.querySelector(".fb-frosty-launcher")],
      ["HUD tools", document.querySelector(".fb-3d-hud__tools")],
    ];
    for (const container of containers) {
      const hangsFromTools = container.matches(
        ".fb-3d-feature-nav, .fb-3d-player-menu__panel",
      );
      for (const [label, other] of keepClear)
        if (
          !(hangsFromTools && label === "HUD tools") &&
          other &&
          shown(other) &&
          !container.contains(other) &&
          hit(rect(container), rect(other))
        )
          problems.push(`${name(container)} covers the ${label}`);
    }
    return [...new Set(problems)];
  });
}

async function phoneShot(page: Page, size: string, name: string) {
  const dir = process.env.MOBILE_UI_SHOTS;
  if (dir)
    await page.screenshot({
      path: `${dir}/${size}/${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`,
    });
}

test.describe("landscape phones: menus and panels", () => {
  test.use({ isMobile: true, hasTouch: true });
  for (const size of PHONE_SIZES) {
    test(`${size.width} x ${size.height}: the guide, every place, the account menu and Frosty fit`, async ({
      page,
    }) => {
      test.setTimeout(900_000);
      const label = `${size.width}x${size.height}`;
      const found: string[] = [];
      const check = async (what: string) => {
        await phoneShot(page, label, what);
        for (const problem of await uiProblems(page))
          found.push(`${what}: ${problem}`);
      };
      const open = async () => {
        await page.setViewportSize(size);
        await enterVillage(page);
        await expect(page.getByTestId("rotate-device")).toHaveCount(0);
      };

      // Held upright, the phone shows only the rotate overlay.
      await page.setViewportSize({ width: size.height, height: size.width });
      await enterVillage(page);
      await expect(page.getByTestId("rotate-device")).toBeVisible();
      await phoneShot(page, label, "rotate-overlay-portrait");
      const card = await page.locator(".fb-rotate__card").boundingBox();
      if (
        !card ||
        card.x < 0 ||
        card.y < 0 ||
        card.x + card.width > size.height ||
        card.y + card.height > size.width
      )
        found.push("rotate-overlay: the card is not fully on screen");
      await open();
      await check("village");
      await page.getByText("Village guide").click();
      await expect(page.locator(".fb-3d-feature-nav")).toBeVisible();
      await check("village-guide-menu");
      const places = await page
        .locator(".fb-3d-feature-nav button")
        .evaluateAll((buttons) =>
          buttons.map((button) => (button.textContent ?? "").trim()),
        );
      expect(places.length).toBeGreaterThanOrEqual(21);

      await page.keyboard.press("Escape");
      await page.locator(".fb-3d-player-menu > summary").click();
      await check("account-menu");

      await open();
      await page.locator(".fb-frosty-launcher").click();
      await page.waitForTimeout(700);
      await check("frosty-chat");

      for (const [index, place] of places.entries()) {
        await open();
        await page.getByText("Village guide").click();
        await page
          .locator(".fb-3d-feature-nav button")
          .nth(index)
          .click({ timeout: 20_000 });
        await page.waitForTimeout(1600);
        await check(`place-${index + 1}-${place}`);
      }
      expect(found, `${label}\n${found.join("\n")}`).toEqual([]);
    });
  }
});
