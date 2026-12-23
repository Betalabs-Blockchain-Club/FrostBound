import type { ChainOverview } from "@frostbound/contracts";
import type { AuthenticatedApiRequest } from "../../lib/api.js";

export const chainApi = (request: AuthenticatedApiRequest) => ({
  overview: () => request<ChainOverview>("/v1/admin/chain"),
  /** The server checks the deployment on chain before it keeps it. */
  recordDeployment: (transactionHash: string) =>
    request<{ address: string }>("/v1/admin/chain/deployment", {
      method: "POST",
      body: JSON.stringify({ transactionHash }),
    }),
  /** The server checks the transaction against its receipts before it counts. */
  submitTransaction: (transactionHash: string) =>
    request<{ receiptCount: number }>("/v1/admin/chain/transactions", {
      method: "POST",
      body: JSON.stringify({ transactionHash }),
    }),
});

export type ChainApi = ReturnType<typeof chainApi>;
