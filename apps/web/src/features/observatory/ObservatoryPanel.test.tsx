import { renderToStaticMarkup } from "react-dom/server";
import type { CommunityTransaction } from "@frostbound/contracts";
import { describe, expect, it } from "vitest";
import { fetchCommunityFeed, polygonScanUrl } from "./api.js";
import {
  ObservatoryView,
  mergeUnique,
  type ObservatoryViewProps,
} from "./ObservatoryPanel.js";

const hex = (c: string) => `0x${c.repeat(64)}`;

const tx = (
  c: string,
  status: CommunityTransaction["status"],
  extra: Partial<CommunityTransaction> = {},
): CommunityTransaction => ({
  hash: hex(c),
  chainId: 80002,
  networkName: "Polygon Amoy Testnet",
  eventType: "purchase_receipts",
  description:
    "Recorded 2 Snowflake purchase receipts from the FrostBound community.",
  status,
  submittedAt: "2026-12-16T10:00:00.000Z",
  confirmedAt: status === "confirmed" ? "2026-12-16T10:01:00.000Z" : null,
  blockNumber: status === "pending" ? null : 15200000,
  purchaseReceipts: 2,
  refundReceipts: 0,
  snowflakesRecorded: 30,
  explorerUrl: `https://amoy.polygonscan.com/tx/${hex(c)}`,
  ...extra,
});

const noop = () => undefined;
const view = (props: Partial<ObservatoryViewProps> = {}) =>
  renderToStaticMarkup(
    <ObservatoryView
      filter="all"
      items={[]}
      cursor={null}
      available
      recording
      loading={false}
      loadingMore={false}
      error={null}
      selected={null}
      onFilter={noop}
      onRefresh={noop}
      onMore={noop}
      onOpen={noop}
      onBack={noop}
      {...props}
    />,
  );

describe("The Observatory view", () => {
  it("states its scope and keeps Purchase History separate", () => {
    const html = view();
    expect(html).toContain("FrostBound community");
    expect(html).toContain("not a complete blockchain explorer");
    expect(html).toContain("no names, emails or wallets");
    expect(html).toContain("Purchase History");
  });

  it("lists transactions with distinct, labelled states", () => {
    const html = view({
      items: [tx("c", "pending"), tx("b", "confirmed"), tx("a", "failed")],
    });
    for (const word of ["Pending", "Confirmed", "Failed"])
      expect(html).toContain(word);
    expect(html).toContain("fb-obs__card--pending");
    expect(html).toContain("fb-obs__card--confirmed");
    expect(html).toContain("fb-obs__card--failed");
    expect(html.match(/<li>/g)).toHaveLength(3);
    expect(html).toContain("Open details");
    expect(html).toContain("everything recorded so far");
  });

  it("offers Load more only while there is another page", () => {
    expect(view({ items: [tx("b", "confirmed")], cursor: "n" })).toContain(
      "Load more",
    );
    expect(view({ items: [tx("b", "confirmed")] })).not.toContain("Load more");
    expect(
      view({ items: [tx("b", "confirmed")], cursor: "n", loadingMore: true }),
    ).toContain("Loading…");
  });

  it("shows a confirmed transaction's details and a safe PolygonScan link", () => {
    const html = view({ selected: tx("b", "confirmed") });
    expect(html).toContain("Transaction details");
    expect(html).toContain("15200000");
    expect(html).toContain("Polygon Amoy Testnet");
    expect(html).toContain(hex("b"));
    expect(html).toContain("Snowflake purchase receipts");
    expect(html).toContain("View on PolygonScan");
    expect(html).toContain(
      `href="https://amoy.polygonscan.com/tx/${hex("b")}"`,
    );
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain("Back to activity");
  });

  it("shows a pending transaction as not yet in a block", () => {
    const html = view({ selected: tx("c", "pending") });
    expect(html).toContain("Not in a block yet");
    expect(html).toContain("waiting for enough confirmations");
  });

  it("shows a failed transaction plainly", () => {
    const html = view({ selected: tx("a", "failed") });
    expect(html).toContain("did not succeed");
  });

  it("never trusts a link the server sends", () => {
    const html = view({
      selected: tx("b", "confirmed", { explorerUrl: "https://evil.example/x" }),
    });
    expect(html).not.toContain("evil.example");
    expect(polygonScanUrl("javascript:alert(1)")).toBeNull();
    expect(polygonScanUrl(`${hex("b")}x`)).toBeNull();
    expect(polygonScanUrl(hex("B"))).toBe(
      `https://amoy.polygonscan.com/tx/${hex("b")}`,
    );
  });

  it("explains loading, an empty feed, an unconnected one and an error", () => {
    expect(view({ loading: true })).toContain("Scanning the sky");
    expect(view()).toContain("No transactions have been published yet");
    expect(view({ recording: false })).toContain(
      "not recording purchase receipts",
    );
    expect(view({ filter: "failed" })).toContain(
      "No failed transactions to show",
    );
    const none = view({ available: false });
    expect(none).toContain("not connected in this environment");
    expect(none).toContain("No sample transactions are displayed as real");
    const bad = view({ error: "Try again later." });
    expect(bad).toContain('role="alert"');
    expect(bad).toContain("cannot read FrostBound");
  });

  it("marks the chosen filter and has no personal or administrative controls", () => {
    const html = view({ filter: "confirmed", items: [tx("b", "confirmed")] });
    expect(html).toMatch(/aria-pressed="true"[^>]*>Confirmed/);
    expect(html).toContain("Refresh");
    const text = html.toLowerCase();
    for (const word of ["my transactions", "publish ", "pause", "deploy"])
      expect(text).not.toContain(word);
  });
});

describe("Observatory requests", () => {
  it("asks for one page of the public feed, by status and cursor", async () => {
    const paths: string[] = [];
    const request = async <T,>(path: string) => {
      paths.push(path);
      return {} as T;
    };
    await fetchCommunityFeed(request, { status: "pending", cursor: "c1" });
    await fetchCommunityFeed(request, { status: "all" });
    expect(paths[0]).toBe(
      "/v1/observatory/feed?limit=10&cursor=c1&status=pending",
    );
    expect(paths[1]).toBe("/v1/observatory/feed?limit=10");
  });
});

describe("mergeUnique", () => {
  it("keeps order and drops repeats", () => {
    const merged = mergeUnique(
      [tx("c", "pending"), tx("b", "confirmed")],
      [tx("b", "confirmed"), tx("a", "failed")],
    );
    expect(merged.map((t) => t.hash)).toEqual([hex("c"), hex("b"), hex("a")]);
  });
});
