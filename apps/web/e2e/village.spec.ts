import { expect, test, type Page } from "@playwright/test";
import { COTTAGE_MANIFEST } from "@frostbound/contracts";

const response = (data: unknown) => ({ data, requestId: "e2e" });

async function mockServices(page: Page, apiFailure = false) {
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
            purchases: false,
            distribution: false,
            chainIndexer: false,
            sponsoredGas: false,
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
          ownedItems: [],
          resources: [{ resource: "snowflakes", quantity: 37 }],
          totalContributionPoints: 0,
        }),
      });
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
          totalContributionPoints: 0,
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
          paidPurchasesAwardPoints: false,
          entries: [],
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
          totalCommunityPoints: 0,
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
              playMoneyPrice: 1,
              priceWei: "5000000000000000",
              leaderboardPoints: 0,
              limitedStock: false,
            },
          ],
          playMoneyRateWei: "0",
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

async function enterVillage(page: Page, path = "/") {
  const missingAuthHeaders = await mockServices(page);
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
    10,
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
      10,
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
    ["terrain.glb", "front-yard-fir-tree.glb", "garland-lamp-post.glb"].map(
      (filename) =>
        page.waitForResponse(
          (response) =>
            response.url().endsWith(`/${filename}`) &&
            response.status() === 200,
        ),
    ),
  );
  await page.getByRole("button", { name: "Your Cottage" }).click();
  await cottageAssetResponses;
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-focused-location-id",
    "your-cottage",
  );
  const cottageAssets = await page
    .locator(".fb-3d-world")
    .getAttribute("data-focused-assets");
  expect(cottageAssets).toContain("terrain.glb");
  expect(cottageAssets).toContain("porch-rail-garland-run.glb");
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

test("hotspot swaps the central environment, keeps Market below it and returns without reloading the Canvas", async ({
  page,
}) => {
  await enterVillage(page);
  const canvas = page.locator(".fb-3d-world canvas");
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
    canvasBounds.y + canvasBounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    canvasBounds.x + canvasBounds.width / 2 + 90,
    canvasBounds.y + canvasBounds.height / 2 + 35,
    { steps: 5 },
  );
  await page.mouse.up();
  const cameraAfter = await canvas.screenshot();
  expect(cameraBefore.equals(cameraAfter)).toBe(false);
  await expect(page.locator(".fb-3d-world")).toHaveAttribute(
    "data-focused-asset",
    "candy-shop.glb",
  );
  await expect(page.locator(".fb-3d-location-panel")).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Village feature" }),
  ).toContainText("Village Market");
  await expect(page.getByText(/purchases remain disabled/i)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Request Quote|Verify Wallet/ }),
  ).toBeDisabled();
  await expect(canvas).toBeAttached();
  const worldBounds = await page.locator(".fb-3d-world").boundingBox();
  const featureBounds = await page
    .locator(".fb-3d-feature-panel")
    .boundingBox();
  expect(
    worldBounds && featureBounds && featureBounds.y,
  ).toBeGreaterThanOrEqual(
    worldBounds ? worldBounds.y + worldBounds.height : 0,
  );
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

test("in-world guide routes existing features through the village panel", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await enterVillage(page, "/diary");
  for (const [label, path] of [
    ["Diary", "/diary"],
    ["Inventory", "/inventory"],
    ["Cottage", "/cottage"],
    ["Profile", "/profile"],
    ["Wishing Well", "/wishes"],
    ["Activities & Quests", "/activities"],
    ["Leaderboard & Achievements", "/leaderboard"],
    ["Village Tree", "/tree"],
    ["Observatory", "/observatory"],
    ["Community", "/community"],
    ["Wallet", "/wallet"],
    ["Visit Cottage", "/visit-cottage"],
  ]) {
    await page
      .getByRole("navigation", { name: "Switch village feature" })
      .getByRole("button", { name: label, exact: true })
      .dispatchEvent("click");
    await expect(page).toHaveURL(new RegExp(`${path.replaceAll("/", "\\/")}$`));
    await expect(
      page.locator(".fb-3d-feature-panel"),
      `Panel for ${path} at ${page.url()}, errors: ${pageErrors.join(" | ")}`,
    ).toBeAttached();
    await expect(page.locator(".fb-3d-world canvas")).toBeAttached();
    const routeAssets: Record<string, string> = {
      "/cottage": "porch-front-cottage.glb",
      "/activities": "ice-rink-tile.glb",
      "/tree": "village-christmas-tree.glb",
    };
    if (routeAssets[path]) {
      await expect(page.locator(".fb-3d-world")).toHaveAttribute(
        "data-focused-asset",
        routeAssets[path],
      );
    }
  }
});

test("direct old feature URLs stay inside the village and unauthenticated users cannot enter", async ({
  page,
}) => {
  await enterVillage(page, "/diary");
  await expect(
    page.getByRole("region", { name: "Village feature" }),
  ).toBeVisible();
  await page.goto("/e2e/harness.html?path=%2Fmarket&mode=signed-out");
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
  await expect(page.locator(".fb-3d-world")).toHaveCount(0);
});

test("disabled optional routes expose only their feature gate inside the village", async ({
  page,
}) => {
  await enterVillage(page, "/secret-santa");
  await expect(
    page.getByRole("region", { name: "Village feature" }),
  ).toContainText("not enabled for the current event");
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toHaveCount(0);
  await expect(page.locator(".fb-3d-world canvas")).toBeAttached();
});

test("account API failures are visible and do not prevent exploration", async ({
  page,
}) => {
  await mockServices(page, true);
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
  await page
    .getByRole("button", { name: "Visit a public cottage" })
    .click({ force: true });
  await expect(
    page.getByRole("region", { name: "Village feature" }),
  ).toContainText("Visit a cottage");
  await page.getByLabel("Player ID").fill("private_student");
  await page
    .getByRole("button", { name: "Visit cottage", exact: true })
    .click({ force: true });
  await expect(page.getByRole("alert")).toContainText(
    "This cottage is private",
  );
});
