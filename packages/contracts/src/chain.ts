/** The one network FrostBound uses. */
export const POLYGON_AMOY_CHAIN_ID = 80002 as const;
export const POLYGON_AMOY_EXPLORER_BASE_URL =
  "https://amoy.polygonscan.com" as const;

export function isValidEvmAddress(address: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(address);
}
