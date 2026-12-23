import type {
  CommunityFeed,
  CommunityTransaction,
} from "@frostbound/contracts";

/** Reads one JSON endpoint; `request` is the app's own API client. */
export type ObservatoryRequest = <T>(path: string) => Promise<T>;

export type StatusFilter = "all" | "pending" | "confirmed" | "failed";

export interface FeedQuery {
  cursor?: string | undefined;
  status?: StatusFilter | undefined;
}

export function fetchCommunityFeed(
  request: ObservatoryRequest,
  { cursor, status }: FeedQuery = {},
): Promise<CommunityFeed> {
  const query = new URLSearchParams({ limit: "10" });
  if (cursor) query.set("cursor", cursor);
  if (status && status !== "all") query.set("status", status);
  return request<CommunityFeed>(`/v1/observatory/feed?${query.toString()}`);
}

export function fetchCommunityTransaction(
  request: ObservatoryRequest,
  hash: string,
): Promise<CommunityTransaction> {
  return request<CommunityTransaction>(
    `/v1/observatory/transactions/${encodeURIComponent(hash)}`,
  );
}

const HASH = /^0x[0-9a-fA-F]{64}$/;

/**
 * The PolygonScan Amoy page for a transaction, built here from the hash alone
 * so that nothing the server sends can point the link somewhere else.
 */
export function polygonScanUrl(hash: string): string | null {
  return HASH.test(hash)
    ? `https://amoy.polygonscan.com/tx/${hash.toLowerCase()}`
    : null;
}
