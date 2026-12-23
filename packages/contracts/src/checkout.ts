/** What the player is shown before any Snowflake purchase. Server-computed. */
export interface PurchasePreview {
  items: Array<{ id: string; name: string; price: number }>;
  total: number;
  balance: number;
  remaining: number;
  /** A public receipt of the purchase will be recorded on Polygon Amoy. */
  onChainReceipt: boolean;
}
