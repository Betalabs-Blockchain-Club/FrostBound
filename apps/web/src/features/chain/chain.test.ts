import { describe, expect, it, vi } from "vitest";
import { keccak256, type Hex } from "viem";
import { publishCall, type PendingReceipt } from "@frostbound/contracts";
import {
  ADMIN_DELAY_SECONDS,
  canPublish,
  clientsFor,
  inspect,
  loadArtifact,
  reviewBatch,
  deploymentBlocker,
  reviewDeployment,
  sendBatch,
  sendDeployment,
  waitForConfirmations,
} from "./transactions.js";
import {
  findMetaMask,
  formatPol,
  diagnoseWalletError,
  friendlyError,
  logWalletError,
  sanitize,
  walletErrorCode,
  WalletController,
  type Eip1193Provider,
} from "./wallet.js";

const ME = "0x70997970c51812dc3a010c7d01b50e0d17dc79c8";
// Account 2, the automatic publisher, pinned by the server.
const PUBLISHER = `0x${"e".repeat(40)}`;
const PINNED = { admin: ME, publisher: PUBLISHER };
const OTHER = "0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc";
const CONTRACT = `0x${"c".repeat(40)}`;
const HASH = `0x${"a".repeat(64)}` as Hex;
const POL = 10n ** 18n;

/** A MetaMask stand-in that records every request it is asked. */
function fakeWallet(
  options: {
    chainId?: number;
    balance?: bigint;
    known?: number[];
    reject?: string[];
    fail?: Record<string, Error>;
    receipts?: Record<string, unknown>;
    head?: number;
  } = {},
) {
  const calls: { method: string; params: unknown }[] = [];
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const state = {
    chainId: options.chainId ?? 80002,
    balance: options.balance ?? 90n * POL,
    head: options.head ?? 100,
    accounts: [] as string[],
  };
  const provider: Eip1193Provider & {
    calls: typeof calls;
    state: typeof state;
    emit(event: string, ...args: unknown[]): void;
    listenerCount(): number;
  } = {
    isMetaMask: true,
    calls,
    state,
    emit: (event, ...args) =>
      listeners.get(event)?.forEach((listener) => listener(...args)),
    listenerCount: () =>
      [...listeners.values()].reduce((n, set) => n + set.size, 0),
    on(event, listener) {
      (listeners.get(event) ?? listeners.set(event, new Set()).get(event)!).add(
        listener as (...args: unknown[]) => void,
      );
    },
    removeListener(event, listener) {
      listeners.get(event)?.delete(listener as (...args: unknown[]) => void);
    },
    async request({ method, params }) {
      calls.push({ method, params });
      if (options.fail?.[method]) throw options.fail[method];
      if (options.reject?.includes(method))
        throw Object.assign(new Error("User rejected the request."), {
          code: 4001,
        });
      switch (method) {
        case "eth_requestAccounts":
          state.accounts = [ME];
          return [ME];
        case "eth_accounts":
          return state.accounts;
        case "eth_chainId":
          return `0x${state.chainId.toString(16)}`;
        case "eth_getBalance":
          return `0x${state.balance.toString(16)}`;
        case "wallet_switchEthereumChain": {
          const id = Number((params as { chainId: string }[])[0]!.chainId);
          if (!(options.known ?? [80002, 1]).includes(id))
            throw Object.assign(new Error("Unrecognized chain"), {
              code: 4902,
            });
          state.chainId = id;
          return null;
        }
        case "wallet_addEthereumChain":
          state.chainId = Number((params as { chainId: string }[])[0]!.chainId);
          return null;
        case "wallet_revokePermissions":
          state.accounts = [];
          return null;
        case "eth_estimateGas":
          return "0x" + (1_190_164).toString(16);
        case "eth_maxPriorityFeePerGas":
          return "0x5d21dba00"; // 25 gwei
        case "eth_gasPrice":
          return "0x1176592e00"; // 75 gwei
        case "eth_getBlockByNumber":
          return {
            number: "0x64",
            hash: HASH,
            parentHash: HASH,
            timestamp: "0x1",
            baseFeePerGas: "0x6fc23ac00", // 30 gwei
            gasLimit: "0x1c9c380",
            gasUsed: "0x0",
            miner: ME,
            nonce: "0x0000000000000000",
            transactions: [],
            uncles: [],
            difficulty: "0x0",
            extraData: "0x",
            logsBloom: "0x" + "0".repeat(512),
            sha3Uncles: HASH,
            size: "0x1",
            stateRoot: HASH,
            receiptsRoot: HASH,
            transactionsRoot: HASH,
            totalDifficulty: "0x0",
            mixHash: HASH,
          };
        case "eth_sendTransaction":
          return HASH;
        case "eth_blockNumber":
          return `0x${state.head.toString(16)}`;
        case "eth_getTransactionReceipt": {
          const found = options.receipts?.[(params as string[])[0]!];
          return found ?? null;
        }
        case "eth_call":
          // hasRole / SUBMITTER_ROLE: 32 bytes, the last one set.
          return "0x" + "0".repeat(63) + "1";
        default:
          throw new Error(`unexpected request ${method}`);
      }
    },
  };
  return provider;
}

const receipt = (
  n: number,
  extra: Partial<PendingReceipt> = {},
): PendingReceipt => ({
  receiptId: `0x${n.toString(16).padStart(64, "0")}`,
  kind: "purchase",
  itemId: "warm_lantern",
  itemName: "Warm Lantern",
  snowflakes: 40,
  at: 1_797_206_400,
  playerReference: `0x${"2".repeat(64)}`,
  itemReference: `0x${"3".repeat(64)}`,
  parentId: null,
  schemaVersion: 1,
  createdAt: "2026-12-15T10:00:00.000Z",
  blocked: null,
  ...extra,
});

/** Anything that could expose or move a key is never asked for. */
const FORBIDDEN =
  /sign|encrypt|decrypt|privateKey|mnemonic|seed|export|watchAsset|sendRawTransaction/i;
const neverSigned = (provider: { calls: { method: string }[] }) =>
  expect(
    provider.calls.map((c) => c.method).filter((m) => FORBIDDEN.test(m)),
  ).toEqual([]);

describe("finding MetaMask", () => {
  it("picks MetaMask from several injected wallets, and nothing else", () => {
    const metamask = fakeWallet();
    const other: Eip1193Provider = { request: async () => null };
    expect(
      findMetaMask({ ethereum: { ...other, providers: [other, metamask] } }),
    ).toBe(metamask);
    expect(findMetaMask({ ethereum: other })).toBeNull();
    expect(findMetaMask({})).toBeNull();
  });
});

describe("the wallet controller", () => {
  it("says so when MetaMask is missing", async () => {
    const wallet = new WalletController(null);
    expect(wallet.getSnapshot().status).toBe("unavailable");
    await wallet.connect();
    expect(wallet.getSnapshot().status).toBe("unavailable");
  });

  it("connects, shows the address and the live Amoy balance", async () => {
    const provider = fakeWallet({ balance: 90n * POL + POL / 2n });
    const wallet = new WalletController(provider);
    await wallet.connect();
    const state = wallet.getSnapshot();
    expect(state).toMatchObject({
      status: "connected",
      address: ME,
      chainId: 80002,
      balanceWei: 90n * POL + POL / 2n,
    });
    expect(wallet.onAmoy).toBe(true);
    expect(formatPol(state.balanceWei!)).toBe("90.5 POL");
    // The balance follows the chain.
    provider.state.balance = 89n * POL;
    await wallet.refresh();
    expect(wallet.getSnapshot().balanceWei).toBe(89n * POL);
    wallet.dispose();
    neverSigned(provider);
  });

  it("knows when the wallet is on the wrong network and can switch it", async () => {
    const provider = fakeWallet({ chainId: 1 });
    const wallet = new WalletController(provider);
    await wallet.connect();
    expect(wallet.onAmoy).toBe(false);
    await wallet.switchToAmoy();
    expect(wallet.onAmoy).toBe(true);
    expect(
      provider.calls.some((c) => c.method === "wallet_addEthereumChain"),
    ).toBe(false);
    wallet.dispose();
  });

  it("adds Polygon Amoy when MetaMask has never heard of it", async () => {
    const provider = fakeWallet({ chainId: 1, known: [1] });
    const wallet = new WalletController(provider);
    await wallet.connect();
    await wallet.switchToAmoy();
    expect(wallet.onAmoy).toBe(true);
    const added = provider.calls.find(
      (c) => c.method === "wallet_addEthereumChain",
    )!;
    const [params] = added.params as {
      chainId: string;
      nativeCurrency: { symbol: string };
    }[];
    expect(params!.chainId).toBe("0x13882");
    expect(params!.nativeCurrency.symbol).toBe("POL");
    wallet.dispose();
  });

  it("handles a wallet that declines", async () => {
    const provider = fakeWallet({ reject: ["eth_requestAccounts"] });
    const wallet = new WalletController(provider);
    await wallet.connect();
    expect(wallet.getSnapshot()).toMatchObject({
      status: "disconnected",
      error: "You declined the request in MetaMask.",
    });
    expect(provider.listenerCount()).toBe(0);
  });

  it("follows account and network changes made in MetaMask", async () => {
    const provider = fakeWallet();
    const wallet = new WalletController(provider);
    await wallet.connect();
    provider.state.balance = 5n * POL;
    provider.emit("accountsChanged", [OTHER]);
    await Promise.resolve();
    await wallet.refresh();
    expect(wallet.getSnapshot()).toMatchObject({
      address: OTHER,
      balanceWei: 5n * POL,
    });
    provider.state.chainId = 137;
    provider.emit("chainChanged", "0x89");
    expect(wallet.getSnapshot().chainId).toBe(137);
    expect(wallet.onAmoy).toBe(false);
    // MetaMask disconnects the site, or locks.
    provider.emit("accountsChanged", []);
    expect(wallet.getSnapshot()).toMatchObject({
      status: "disconnected",
      address: null,
    });
    expect(provider.listenerCount()).toBe(0);
  });

  it("disconnects cleanly and does not quietly reconnect", async () => {
    const provider = fakeWallet();
    const memory = new Map<string, string>();
    const options = {
      memory: {
        getItem: (k: string) => memory.get(k) ?? null,
        setItem: (k: string, v: string) => void memory.set(k, v),
        removeItem: (k: string) => void memory.delete(k),
      },
    };
    const wallet = new WalletController(provider, options);
    await wallet.connect();
    await wallet.disconnect();
    expect(wallet.getSnapshot()).toMatchObject({
      status: "disconnected",
      address: null,
      balanceWei: null,
    });
    expect(provider.listenerCount()).toBe(0);
    expect(
      provider.calls.some((c) => c.method === "wallet_revokePermissions"),
    ).toBe(true);
    provider.state.accounts = [ME];
    await new WalletController(provider, options).restore();
    expect(
      provider.calls.filter((c) => c.method === "eth_accounts"),
    ).toHaveLength(0);
    neverSigned(provider);
  });

  it("restores an account MetaMask already shares, without a prompt", async () => {
    const provider = fakeWallet();
    provider.state.accounts = [ME];
    const wallet = new WalletController(provider);
    await wallet.restore();
    expect(wallet.getSnapshot().address).toBe(ME);
    expect(provider.calls.some((c) => c.method === "eth_requestAccounts")).toBe(
      false,
    );
    wallet.dispose();
  });

  it("explains MetaMask's errors", () => {
    expect(friendlyError({ code: 4001 })).toMatch(/declined/);
    expect(friendlyError({ code: -32002 })).toMatch(
      /already has a request open/,
    );
    expect(friendlyError(new Error("insufficient funds for gas"))).toMatch(
      /enough POL/,
    );
    expect(
      friendlyError(new Error("fetch https://rpc.example/key123 failed")),
    ).not.toMatch(/key123/);
  });
});

describe("reviewing and signing a deployment", () => {
  it("shows what it will deploy and what it costs, and sends nothing yet", async () => {
    const provider = fakeWallet();
    const artifact = await loadArtifact();
    const review = await reviewDeployment(provider, ME, PINNED);
    expect(review.contractName).toBe("FrostBoundPurchaseReceipt");
    expect(review.chainId).toBe(80002);
    expect(review.constructorArguments).toEqual({
      admin: ME,
      submitter: PUBLISHER,
      adminDelaySeconds: ADMIN_DELAY_SECONDS,
    });
    expect(review.bytecodeHash).toBe(keccak256(artifact.bytecode as Hex));
    expect(review.data.startsWith(artifact.bytecode)).toBe(true);
    // Three constructor words follow the code: admin, submitter, delay.
    const args = review.data.slice(artifact.bytecode.length);
    expect(args).toHaveLength(192);
    expect(args.slice(24, 64)).toBe(ME.slice(2));
    expect(args.slice(88, 128)).toBe(PUBLISHER.slice(2));
    expect(BigInt(`0x${args.slice(128)}`)).toBe(86_400n);
    expect(review.quote.gas).toBe(1_190_164n);
    expect(review.quote.gasLimit).toBe((1_190_164n * 12n) / 10n);
    expect(review.quote.maxCostWei).toBe(
      review.quote.gasLimit * review.quote.maxFeePerGas,
    );
    expect(review.quote.maxCostWei).toBeLessThan(POL);
    expect(provider.calls.some((c) => c.method === "eth_sendTransaction")).toBe(
      false,
    );
  });

  it("gives account 2 the submitter role and account 1 the admin, never both to one wallet", async () => {
    const review = await reviewDeployment(fakeWallet(), ME, PINNED);
    expect(review.constructorArguments.admin).toBe(ME);
    expect(review.constructorArguments.submitter).toBe(PUBLISHER);
    expect(review.constructorArguments.submitter).not.toBe(ME);
  });

  it("refuses to review from any wallet but the pinned administrator", async () => {
    const provider = fakeWallet();
    const other = `0x${"1".repeat(40)}`;
    await expect(reviewDeployment(provider, other, PINNED)).rejects.toThrow(
      /only the administrator/,
    );
    expect(provider.calls.some((c) => c.method === "eth_sendTransaction")).toBe(
      false,
    );
  });

  it("refuses when the publisher or administrator is missing, invalid, or the same", async () => {
    const provider = fakeWallet();
    const bad = [
      { admin: ME, publisher: null },
      { admin: ME, publisher: undefined },
      { admin: ME, publisher: "0x1234" },
      { admin: ME, publisher: ME },
      { admin: null, publisher: PUBLISHER },
      { admin: "nope", publisher: PUBLISHER },
    ];
    for (const pinned of bad)
      await expect(reviewDeployment(provider, ME, pinned)).rejects.toThrow();
    // There is no fallback that makes the connected wallet the submitter.
    expect(deploymentBlocker(ME, ME, null)).toMatch(
      /RECEIPT_PUBLISHER_ADDRESS/,
    );
    expect(deploymentBlocker(ME, null, PUBLISHER)).toMatch(
      /RECEIPT_ADMIN_ADDRESS/,
    );
    expect(deploymentBlocker(ME, ME, ME)).toMatch(/different accounts/);
    expect(deploymentBlocker(null, ME, PUBLISHER)).toMatch(/Connect/);
    expect(deploymentBlocker(ME, ME, PUBLISHER)).toBeNull();
  });

  it("refuses to send if MetaMask moved to another account after the review", async () => {
    const provider = fakeWallet();
    const review = await reviewDeployment(provider, ME, PINNED);
    const moved = {
      ...provider,
      request: async (args: { method: string; params?: unknown }) =>
        args.method === "eth_accounts"
          ? [`0x${"2".repeat(40)}`]
          : provider.request(args),
    };
    await expect(sendDeployment(moved, review)).rejects.toThrow(
      /no longer on the administrator/,
    );
    expect(provider.calls.some((c) => c.method === "eth_sendTransaction")).toBe(
      false,
    );
  });

  it("asks MetaMask for one deployment, from the connected wallet, with no value", async () => {
    const provider = fakeWallet();
    await provider.request({ method: "eth_requestAccounts" });
    const review = await reviewDeployment(provider, ME, PINNED);
    expect(await sendDeployment(provider, review)).toBe(HASH);
    const sent = provider.calls.filter(
      (c) => c.method === "eth_sendTransaction",
    );
    expect(sent).toHaveLength(1);
    const [tx] = sent[0]!.params as Record<string, string | undefined>[];
    expect(tx!.from).toBe(ME);
    expect(tx!.to).toBeUndefined();
    expect(tx!.value === undefined || BigInt(tx!.value) === 0n).toBe(true);
    expect(tx!.data).toBe(review.data);
    neverSigned(provider);
  });

  it("stops quietly when the wallet declines the deployment", async () => {
    const provider = fakeWallet({ reject: ["eth_sendTransaction"] });
    await provider.request({ method: "eth_requestAccounts" });
    const review = await reviewDeployment(provider, ME, PINNED);
    const error = await sendDeployment(provider, review).catch((e) => e);
    expect(friendlyError(error)).toBe("You declined the request in MetaMask.");
  });

  it("will not send from the wrong network", async () => {
    const provider = fakeWallet({ chainId: 1 });
    const review = await reviewDeployment(provider, ME, PINNED);
    await expect(sendDeployment(provider, review)).rejects.toThrow();
    expect(provider.calls.some((c) => c.method === "eth_sendTransaction")).toBe(
      false,
    );
  });

  it("reports insufficient POL from the wallet", async () => {
    const provider = fakeWallet({
      fail: {
        eth_sendTransaction: new Error(
          "insufficient funds for gas * price + value",
        ),
      },
    });
    await provider.request({ method: "eth_requestAccounts" });
    const review = await reviewDeployment(provider, ME, PINNED);
    const error = await sendDeployment(provider, review).catch((e) => e);
    expect(friendlyError(error)).toMatch(/enough POL/);
  });
});

describe("reviewing and signing a batch", () => {
  it("estimates the call for the chosen receipts and sends one transaction", async () => {
    const provider = fakeWallet();
    const chosen = Array.from({ length: 10 }, (_, i) => receipt(i + 1));
    const review = await reviewBatch(provider, ME, CONTRACT, chosen);
    expect(review.functionName).toBe("recordPurchases");
    expect(review.data).toBe(publishCall(chosen).data);
    expect(review.snowflakes).toBe(400);
    await sendBatch(provider, review);
    const [tx] = provider.calls.find((c) => c.method === "eth_sendTransaction")!
      .params as Record<string, string>[];
    expect(tx!.to).toBe(CONTRACT);
    expect(tx!.from).toBe(ME);
    expect(tx!.data).toBe(review.data);
    neverSigned(provider);
  });

  it("refuses eleven before MetaMask is ever asked", async () => {
    const provider = fakeWallet();
    const eleven = Array.from({ length: 11 }, (_, i) => receipt(i + 1));
    await expect(reviewBatch(provider, ME, CONTRACT, eleven)).rejects.toThrow(
      /At most 10/,
    );
    expect(provider.calls).toHaveLength(0);
  });

  it("offers nothing when the contract would refuse the call", async () => {
    const provider = fakeWallet({
      fail: {
        eth_estimateGas: new Error("execution reverted: AlreadyRecorded"),
      },
    });
    await expect(
      reviewBatch(provider, ME, CONTRACT, [receipt(1)]),
    ).rejects.toThrow(/reverted|AlreadyRecorded/);
    expect(provider.calls.some((c) => c.method === "eth_sendTransaction")).toBe(
      false,
    );
  });

  it("checks that the wallet may publish", async () => {
    const provider = fakeWallet();
    expect(await canPublish(provider, ME, CONTRACT)).toBe(true);
  });
});

describe("following a transaction", () => {
  const mined = (block: number, status: "0x1" | "0x0" = "0x1") => ({
    [HASH]: {
      status,
      blockNumber: `0x${block.toString(16)}`,
      blockHash: HASH,
      transactionHash: HASH,
      transactionIndex: "0x0",
      from: ME,
      to: CONTRACT,
      cumulativeGasUsed: "0x1",
      gasUsed: "0x1",
      effectiveGasPrice: "0x1",
      logs: [],
      logsBloom: "0x" + "0".repeat(512),
      type: "0x2",
    },
  });

  it("sees pending, mined, deep and reverted", async () => {
    const pending = clientsFor(fakeWallet(), ME).publicClient;
    expect(await inspect(pending, HASH)).toEqual({
      state: "pending",
      confirmations: 0,
    });
    const deep = clientsFor(
      fakeWallet({ receipts: mined(96), head: 100 }),
      ME,
    ).publicClient;
    expect(await inspect(deep, HASH)).toMatchObject({
      state: "mined",
      confirmations: 5,
    });
    const failed = clientsFor(
      fakeWallet({ receipts: mined(100, "0x0"), head: 100 }),
      ME,
    ).publicClient;
    expect(await inspect(failed, HASH)).toMatchObject({ state: "reverted" });
  });

  it("waits for the confirmations it was told to, reporting each look", async () => {
    const provider = fakeWallet({ receipts: mined(100), head: 100 });
    const seen: number[] = [];
    const finished = waitForConfirmations(
      clientsFor(provider, ME).publicClient,
      HASH,
      5,
      (p) => {
        seen.push(p.confirmations);
        provider.state.head += 2;
      },
      { intervalMs: 1 },
    );
    expect(await finished).toMatchObject({ state: "mined" });
    expect(seen).toEqual([1, 3, 5]);
  });

  it("stops at once for a reverted transaction", async () => {
    const provider = fakeWallet({ receipts: mined(100, "0x0"), head: 100 });
    const result = await waitForConfirmations(
      clientsFor(provider, ME).publicClient,
      HASH,
      5,
      () => undefined,
      { intervalMs: 1 },
    );
    expect(result.state).toBe("reverted");
  });
});

describe("explaining a wallet error", () => {
  /** What viem throws when MetaMask answers -32603. */
  const internal = (reason: string) =>
    Object.assign(new Error("An internal error was received.\n\nDetails: x"), {
      name: "InternalRpcError",
      code: -32603,
      shortMessage: "An internal error was received.",
      details: reason,
      cause: Object.assign(new Error(reason), {
        code: -32603,
        data: { cause: null },
      }),
    });

  it("shows the real reason behind -32603 and keeps the code", () => {
    const error = internal("replacement transaction underpriced");
    expect(walletErrorCode(error)).toBe(-32603);
    expect(friendlyError(error)).toBe(
      "MetaMask or its network connection reported an internal error (-32603): replacement transaction underpriced",
    );
    expect(diagnoseWalletError(error)).toEqual({
      code: -32603,
      name: "InternalRpcError",
      summary: "An internal error was received.",
      detail: "replacement transaction underpriced",
    });
    // The error itself is untouched.
    expect(error.code).toBe(-32603);
    expect(error.cause.code).toBe(-32603);
  });

  it("finds the code and reason when they are only on the cause", () => {
    const error = Object.assign(new Error("An internal error was received."), {
      shortMessage: "An internal error was received.",
      cause: {
        code: -32603,
        data: { message: "max fee per gas less than block base fee" },
      },
    });
    expect(walletErrorCode(error)).toBe(-32603);
    expect(friendlyError(error)).toMatch(
      /\(-32603\): max fee per gas less than block base fee/,
    );
  });

  it("says so when there is no reason to give", () => {
    const error = Object.assign(new Error("An internal error was received."), {
      code: -32603,
      shortMessage: "An internal error was received.",
    });
    expect(friendlyError(error)).toMatch(/without saying why.*Activity/);
  });

  it("never shows URLs, keys, long hex or tokens", () => {
    const key = "a".repeat(64);
    const token = "AbCdEf0123456789AbCdEf0123456789xyz";
    const error = internal(
      `failed at https://polygon-amoy.g.alchemy.com/v2/${token} with 0x${key} and ${token}, from 0x${"b".repeat(40)}`,
    );
    const shown = friendlyError(error);
    const logged = JSON.stringify(diagnoseWalletError(error));
    for (const text of [shown, logged]) {
      expect(text).not.toContain("alchemy");
      expect(text).not.toContain(token);
      expect(text).not.toContain(key);
    }
    expect(shown).toContain("[url]");
    expect(shown).toContain("0x" + "b".repeat(40)); // a public address stays
    expect(sanitize("word ".repeat(100), 50)).toHaveLength(50);
  });

  it("keeps the friendly messages for everything else", () => {
    expect(friendlyError({ code: 4001 })).toMatch(/declined/);
    expect(friendlyError({ code: -32002 })).toMatch(/already has a request/);
    expect(friendlyError({ code: 4902 })).toMatch(/does not know this network/);
    expect(friendlyError(new Error("insufficient funds for gas"))).toMatch(
      /enough POL/,
    );
    expect(friendlyError({ code: 4001, cause: { code: -32603 } })).toMatch(
      /declined/,
    );
    expect(friendlyError(new Error("boom"))).toBe("boom");
    expect(friendlyError(null)).toBe("Something went wrong.");
    // A circular cause cannot hang it.
    const loop: Record<string, unknown> = { message: "loop" };
    loop.cause = loop;
    expect(friendlyError(loop)).toBe("loop");
  });

  it("logs only sanitized diagnostics, never the raw error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const token = "AbCdEf0123456789AbCdEf0123456789xyz";
    logWalletError(
      "deployment",
      internal(`bad https://rpc.example/v2/${token} data 0x${"c".repeat(200)}`),
    );
    expect(spy).toHaveBeenCalledTimes(1);
    const [message, payload] = spy.mock.calls[0]!;
    expect(message).toBe("[chain] deployment failed");
    expect(Object.keys(payload as object).sort()).toEqual([
      "code",
      "detail",
      "name",
      "summary",
    ]);
    const everything = JSON.stringify(spy.mock.calls);
    expect(everything).not.toContain(token);
    expect(everything).not.toContain("c".repeat(60));
    expect(everything).not.toContain("rpc.example");
    spy.mockRestore();
  });
});
