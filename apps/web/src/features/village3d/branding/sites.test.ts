import { describe, expect, it } from "vitest";
import { ROADS } from "../townPlan.js";
import {
  BRAND_CLUB,
  BRAND_INSTITUTE,
  flagPosts,
  stageSite,
  gatewaySite,
  streetBanners,
  streetDirection,
  treeBannerSites,
} from "./sites.js";

const everywhere = () => true;

describe("village branding", () => {
  it("uses the two names exactly, with no 'Made by' wording", () => {
    expect(BRAND_CLUB).toBe("BetaLabs Blockchain Club");
    expect(BRAND_INSTITUTE).toBe("IIIT KOTTAYAM");
  });

  it("spans the southern avenue with its posts outside the road", () => {
    const gate = gatewaySite(everywhere);
    expect(gate.x).toBe(0);
    // The avenue is 4.5 wide and villagers stand to 4.3 from its middle.
    expect(gate.half).toBeGreaterThan(4.4);
  });

  it("moves the gateway along when a post would stand on something", () => {
    const blockedAtFirst = (_x: number, z: number) => z !== 21.5;
    expect(gatewaySite(blockedAtFirst).z).not.toBe(21.5);
  });

  it("hangs tree banners facing the tree, outside the square", () => {
    const sites = treeBannerSites(everywhere, ROADS);
    // The square's large institute banner, the club's, and a second institute.
    expect(sites.length).toBe(3);
    for (const s of sites) {
      expect(Math.hypot(s.x, s.z)).toBeGreaterThan(13);
      // Facing the tree: from the banner, the middle is ahead.
      expect(s.nx * -s.x + s.nz * -s.z).toBeGreaterThan(0);
    }
  });

  it("puts a banner on every sixth post, in the order they appear", () => {
    const posts = Array.from({ length: 24 }, (_, i) => ({
      x: 3 + (i % 2) * 0.4,
      z: 14 + i * 1.5,
      rank: 1 + i / 8,
    }));
    const banners = streetBanners(posts, ROADS);
    expect(banners.length).toBe(5);
    expect(banners.map((b) => b.rank)).toEqual(
      [...banners.map((b) => b.rank)].sort((a, b) => a - b),
    );
  });

  it("shows the institute on more street banners than the club", () => {
    const posts = Array.from({ length: 90 }, (_, i) => ({
      x: 3,
      z: 14 + i,
      rank: 1 + i / 30,
    }));
    const kinds = streetBanners(posts, ROADS).map((b) => b.kind);
    const club = kinds.filter((k) => k === "club").length;
    expect(club).toBeGreaterThan(0);
    expect(kinds.length - club).toBeGreaterThan(club * 2);
  });

  it("flags every post at the bridge and every third elsewhere", () => {
    const bridge = { center: [-4, 38] as [number, number], length: 6 };
    const posts = [
      { x: -7.3, z: 38, rank: 2 },
      { x: -0.7, z: 38, rank: 3 },
      ...Array.from({ length: 9 }, (_, i) => ({
        x: 20,
        z: i * 3,
        rank: 1 + i / 9,
      })),
    ];
    const flags = flagPosts(posts, ROADS, bridge);
    expect(flags.filter((f) => f.bridge).length).toBe(2);
    expect(flags.length).toBeGreaterThanOrEqual(5);
  });

  it("finds open ground for the festival stage, facing the square", () => {
    const site = stageSite(everywhere, ROADS);
    expect(site).not.toBeNull();
    expect(site!.nx * -site!.x + site!.nz * -site!.z).toBeGreaterThan(0);
    expect(stageSite(() => false, ROADS)).toBeNull();
  });

  it("hangs a street banner facing along the street, towards its middle", () => {
    // The southern avenue runs along z; a post beside it at x = 2.7.
    const { along, across } = streetDirection(ROADS, 2.7, 16);
    expect(Math.abs(along[1])).toBeGreaterThan(0.99);
    expect(across[0]).toBeLessThan(-0.99);
  });
});
