/**
 * The administrator's MetaMask, and nothing else. FrostBound asks it for the
 * account, its balance and its network, and for signatures on transactions the
 * administrator has just reviewed. It never asks for, receives or stores a
 * private key or recovery phrase: MetaMask does not offer them.
 */
import { AMOY_EXPLORER, POLYGON_AMOY_CHAIN_ID } from "@frostbound/contracts";

export interface Eip1193Provider {
  request(args: { method: string; params?: unknown }): Promise<unknown>;
  on?<A extends unknown[]>(event: string, listener: (...args: A) => void): void;
  removeListener?<A extends unknown[]>(
    event: string,
    listener: (...args: A) => void,
  ): void;
  isMetaMask?: boolean;
  providers?: Eip1193Provider[];
}

/** MetaMask if it is there, even when other wallets share `window.ethereum`. */
export function findMetaMask(
  scope: { ethereum?: Eip1193Provider } = globalThis as {
    ethereum?: Eip1193Provider;
  },
): Eip1193Provider | null {
  const found = scope.ethereum;
  if (!found) return null;
  const all = found.providers?.length ? found.providers : [found];
  return all.find((provider) => provider.isMetaMask) ?? null;
}

const hex = (value: number) => `0x${value.toString(16)}`;
export const AMOY_CHAIN_PARAMS = {
  chainId: hex(POLYGON_AMOY_CHAIN_ID),
  chainName: "Polygon Amoy Testnet",
  nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 },
  rpcUrls: ["https://rpc-amoy.polygon.technology"],
  blockExplorerUrls: [AMOY_EXPLORER],
} as const;

export type WalletStatus =
  "unavailable" | "disconnected" | "connecting" | "connected";

export interface WalletState {
  status: WalletStatus;
  address: string | null;
  chainId: number | null;
  balanceWei: bigint | null;
  error: string | null;
}

/** Wei as POL, exactly: no floating point. */
export function formatPol(wei: bigint, places = 6): string {
  const unit = 10n ** 18n;
  const fraction = (wei % unit).toString().padStart(18, "0").slice(0, places);
  const trimmed = fraction.replace(/0+$/, "");
  return `${wei / unit}${trimmed ? `.${trimmed}` : ""} POL`;
}

/** Removes what must never be shown or logged: URLs, keys, long hex, tokens. */
export function sanitize(text: string, max = 240): string {
  return text
    .replace(/\b(?:https?|wss?):\/\/\S+/gi, "[url]")
    .replace(/\b0x[0-9a-fA-F]{41,}\b/g, "[hex]") // data, hashes, keys (not 20-byte addresses)
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, (word) =>
      /^0x[0-9a-fA-F]{40}$/.test(word) ? word : "[redacted]",
    ) // API keys and tokens; a public address stays
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

interface ErrorLike {
  name?: unknown;
  code?: unknown;
  message?: unknown;
  shortMessage?: unknown;
  details?: unknown;
  cause?: unknown;
  data?: unknown;
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value : undefined;

/** The error and what it wraps, outermost first (bounded, cycle-safe). */
function chainOf(error: unknown): ErrorLike[] {
  const seen = new Set<unknown>();
  const out: ErrorLike[] = [];
  let current = error;
  while (
    current &&
    typeof current === "object" &&
    !seen.has(current) &&
    out.length < 5
  ) {
    seen.add(current);
    out.push(current as ErrorLike);
    current = (current as ErrorLike).cause;
  }
  return out;
}

/** The JSON-RPC code of the error or of the first error it wraps. */
export function walletErrorCode(error: unknown): number | undefined {
  for (const link of chainOf(error))
    if (typeof link.code === "number") return link.code;
  return undefined;
}

export interface WalletErrorDiagnostics {
  /** The code MetaMask returned, unchanged. */
  code: number | undefined;
  name: string | undefined;
  /** viem's summary, e.g. "An internal error was received." */
  summary: string | undefined;
  /** The underlying reason, from the innermost error that has one. */
  detail: string | undefined;
}

/** Safe to show and to log: nothing secret survives `sanitize`. */
export function diagnoseWalletError(error: unknown): WalletErrorDiagnostics {
  const links = chainOf(error);
  const first = links[0];
  const summary = text(first?.shortMessage) ?? text(first?.message);
  let detail: string | undefined;
  for (const link of links) {
    const data = link.data as { message?: unknown } | undefined;
    const candidate =
      text(link.details) ?? text(data?.message) ?? text(link.message);
    // Skip the wrapper's own summary; keep the first genuinely new text.
    if (candidate && candidate !== summary) {
      detail = candidate;
      if (link.details || data?.message) break;
    }
  }
  return {
    code: walletErrorCode(error),
    name: text(first?.name),
    summary: summary ? sanitize(summary) : undefined,
    detail: detail ? sanitize(detail) : undefined,
  };
}

/** Writes sanitized diagnostics to the console, never the raw error. */
export function logWalletError(context: string, error: unknown): void {
  const { code, name, summary, detail } = diagnoseWalletError(error);
  console.error(`[chain] ${context} failed`, { code, name, summary, detail });
}

/** What MetaMask's errors mean to the person who clicked. */
export function friendlyError(error: unknown): string {
  const code = walletErrorCode(error);
  if (code === 4001) return "You declined the request in MetaMask.";
  if (code === -32002)
    return "MetaMask already has a request open. Open MetaMask to continue.";
  if (code === 4902) return "MetaMask does not know this network yet.";
  const known = error as { shortMessage?: string; message?: string };
  const message =
    known?.shortMessage ?? known?.message ?? "Something went wrong.";
  if (/insufficient funds|exceeds the balance/i.test(message))
    return "This wallet does not have enough POL to pay for the transaction.";
  if (code === -32603) {
    // viem's "An internal error was received." hides the real reason.
    const { detail } = diagnoseWalletError(error);
    return detail
      ? `MetaMask or its network connection reported an internal error (-32603): ${detail}`
      : "MetaMask or its network connection reported an internal error (-32603) without saying why. Open the failed entry in MetaMask's Activity for details.";
  }
  return sanitize(message.replace(/(https?|wss?):\/\/\S+/g, "[url]"));
}

const STORAGE_KEY = "fb-chain-wallet-off";
interface Memory {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class WalletController {
  private state: WalletState;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private attached = false;

  constructor(
    readonly provider: Eip1193Provider | null,
    private readonly options: {
      pollMs?: number;
      memory?: Memory | undefined;
    } = {},
  ) {
    this.state = {
      status: provider ? "disconnected" : "unavailable",
      address: null,
      chainId: null,
      balanceWei: null,
      error: null,
    };
  }

  getSnapshot = (): WalletState => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  get onAmoy() {
    return this.state.chainId === POLYGON_AMOY_CHAIN_ID;
  }

  private set(change: Partial<WalletState>) {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  private ask<T>(method: string, params?: unknown): Promise<T> {
    if (!this.provider) throw new Error("MetaMask is not installed.");
    return this.provider.request({
      method,
      ...(params === undefined ? {} : { params }),
    }) as Promise<T>;
  }

  /** Picks up an account MetaMask already shares, without asking. */
  async restore(): Promise<void> {
    if (!this.provider || this.options.memory?.getItem(STORAGE_KEY)) return;
    try {
      const accounts = await this.ask<string[]>("eth_accounts");
      if (accounts[0]) await this.adopt(accounts[0]);
    } catch {
      // Nothing to restore.
    }
  }

  /** Opens MetaMask's own account prompt. */
  async connect(): Promise<void> {
    if (!this.provider) return;
    this.set({ status: "connecting", error: null });
    try {
      const accounts = await this.ask<string[]>("eth_requestAccounts");
      if (!accounts[0]) throw new Error("MetaMask shared no account.");
      this.options.memory?.removeItem(STORAGE_KEY);
      await this.adopt(accounts[0]);
    } catch (error) {
      this.set({ status: "disconnected", error: friendlyError(error) });
    }
  }

  private async adopt(address: string) {
    const chainId = Number(await this.ask<string>("eth_chainId"));
    this.set({
      status: "connected",
      address: address.toLowerCase(),
      chainId,
      error: null,
    });
    this.attach();
    await this.refresh();
  }

  async refresh(): Promise<void> {
    const { address, status } = this.state;
    if (status !== "connected" || !address) return;
    try {
      const balance = await this.ask<string>("eth_getBalance", [
        address,
        "latest",
      ]);
      // The account may have changed while this was being asked.
      if (this.state.address === address)
        this.set({ balanceWei: BigInt(balance) });
    } catch {
      this.set({ balanceWei: null });
    }
  }

  /** Asks MetaMask to move to Polygon Amoy, adding it if it must. */
  async switchToAmoy(): Promise<void> {
    this.set({ error: null });
    try {
      try {
        await this.ask("wallet_switchEthereumChain", [
          { chainId: AMOY_CHAIN_PARAMS.chainId },
        ]);
      } catch (error) {
        if ((error as { code?: number })?.code !== 4902) throw error;
        await this.ask("wallet_addEthereumChain", [AMOY_CHAIN_PARAMS]);
      }
      this.set({
        chainId: Number(await this.ask<string>("eth_chainId")),
      });
      await this.refresh();
    } catch (error) {
      this.set({ error: friendlyError(error) });
    }
  }

  /** Forgets the account here, and asks MetaMask to stop sharing it. */
  async disconnect(): Promise<void> {
    this.detach();
    this.options.memory?.setItem(STORAGE_KEY, "1");
    this.set({
      status: this.provider ? "disconnected" : "unavailable",
      address: null,
      chainId: null,
      balanceWei: null,
      error: null,
    });
    try {
      await this.ask("wallet_revokePermissions", [{ eth_accounts: {} }]);
    } catch {
      // Older MetaMask: it is still forgotten here.
    }
  }

  dispose(): void {
    this.detach();
    this.listeners.clear();
  }

  private readonly onAccounts = (accounts: string[]) => {
    const next = accounts[0];
    if (!next) {
      // Locked, or disconnected from MetaMask's side.
      this.detach();
      this.set({
        status: "disconnected",
        address: null,
        balanceWei: null,
        error: "MetaMask has no account connected to FrostBound.",
      });
      return;
    }
    this.set({ address: next.toLowerCase(), balanceWei: null, error: null });
    void this.refresh();
  };
  private readonly onChain = (chainId: string) => {
    this.set({ chainId: Number(chainId), balanceWei: null });
    void this.refresh();
  };

  private attach() {
    if (this.attached || !this.provider) return;
    this.attached = true;
    this.provider.on?.("accountsChanged", this.onAccounts);
    this.provider.on?.("chainChanged", this.onChain);
    this.timer = setInterval(
      () => void this.refresh(),
      this.options.pollMs ?? 12_000,
    );
  }

  private detach() {
    if (!this.attached) return;
    this.attached = false;
    this.provider?.removeListener?.("accountsChanged", this.onAccounts);
    this.provider?.removeListener?.("chainChanged", this.onChain);
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
}
