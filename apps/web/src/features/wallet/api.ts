import type {
  SiweNonceResponse,
  WalletBindingStatus,
} from "@frostbound/contracts";
import { requestApi } from "../../lib/api.js";

export async function fetchWalletStatus(): Promise<WalletBindingStatus> {
  const response = await requestApi<WalletBindingStatus>("/v1/wallet/status");
  return response.data;
}

export async function requestSiweNonce(
  address: string,
): Promise<SiweNonceResponse> {
  const response = await requestApi<SiweNonceResponse>(
    "/v1/wallet/siwe/nonce",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address }),
    },
  );
  return response.data;
}

export async function verifySiweSignature(
  message: string,
  signature: string,
): Promise<WalletBindingStatus> {
  const response = await requestApi<WalletBindingStatus>(
    "/v1/wallet/siwe/verify",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message, signature }),
    },
  );
  return response.data;
}
