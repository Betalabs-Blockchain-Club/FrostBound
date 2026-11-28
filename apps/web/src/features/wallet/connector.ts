import { POLYGON_AMOY_CHAIN_ID } from "@frostbound/contracts";

export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

export interface WalletConnectorSession {
  address: string;
  chainId: number;
}

const POLYGON_AMOY_HEX_CHAIN_ID = `0x${POLYGON_AMOY_CHAIN_ID.toString(16)}`;

export function getInjectedProvider(): Eip1193Provider | null {
  const win = globalThis as unknown as { ethereum?: Eip1193Provider };
  return win.ethereum ?? null;
}

export async function connectInjectedWallet(
  provider: Eip1193Provider | null = getInjectedProvider(),
): Promise<WalletConnectorSession> {
  if (!provider) {
    throw new Error(
      "No injected wallet detected. Install a compatible Polygon Amoy wallet or continue playing without a wallet.",
    );
  }
  const accounts = (await provider.request({
    method: "eth_requestAccounts",
  })) as string[];
  const address = accounts?.[0];
  if (!address) {
    throw new Error("Wallet did not return an account address");
  }
  const rawChainId = (await provider.request({
    method: "eth_chainId",
  })) as string;
  const chainId = Number.parseInt(rawChainId, 16);
  return { address, chainId };
}

export async function switchToPolygonAmoy(
  provider: Eip1193Provider | null = getInjectedProvider(),
): Promise<void> {
  if (!provider) {
    throw new Error("No wallet provider available");
  }
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: POLYGON_AMOY_HEX_CHAIN_ID }],
    });
  } catch (error) {
    const code = (error as { code?: number })?.code;
    if (code === 4902) {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: POLYGON_AMOY_HEX_CHAIN_ID,
            chainName: "Polygon Amoy Testnet",
            nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 },
            rpcUrls: ["https://rpc-amoy.polygon.technology"],
            blockExplorerUrls: ["https://amoy.polygonscan.com"],
          },
        ],
      });
      return;
    }
    throw error;
  }
}

export async function signSiweChallenge(
  address: string,
  message: string,
  provider: Eip1193Provider | null = getInjectedProvider(),
): Promise<string> {
  if (!provider) {
    throw new Error("No wallet provider available for SIWE signature");
  }
  const signature = (await provider.request({
    method: "personal_sign",
    params: [message, address],
  })) as string;
  if (!signature || typeof signature !== "string") {
    throw new Error("Wallet did not return a valid SIWE signature");
  }
  return signature;
}
