import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  POLYGON_AMOY_CHAIN_ID,
  type AuthoritativePurchaseQuote,
  type SiweNonceResponse,
  type SponsoredPurchaseTransaction,
  type WalletBindingStatus,
} from "@frostbound/contracts";
import {
  PrivyProvider,
  useCreateWallet,
  usePrivy,
  useSendTransaction,
  useSubscribeToJwtAuthWithFlag,
  useWallets,
  type ConnectedWallet,
  type PrivyClientConfig,
} from "@privy-io/react-auth";
import { createPublicClient, getAddress, http } from "viem";
import { polygonAmoy } from "viem/chains";
import type { SessionController } from "../../session/sessionController.js";
import { createAuthenticatedApiRequest } from "../../lib/api.js";
import {
  EmbeddedWalletContext,
  notConfigured,
  type EmbeddedWalletState,
} from "./EmbeddedWalletContext.js";
import {
  assertApprovedSponsoredPurchase,
  chooseWalletProvisioningAction,
  formatPolBalance,
} from "./embeddedWalletPolicy.js";

const EMPTY_WALLET_STATE = {
  address: null,
  balance: null,
  source: null,
  loading: false,
  error: null,
  balanceError: null,
} as const;

type WalletRuntimeState = {
  address: string | null;
  balance: string | null;
  source: EmbeddedWalletState["source"];
  loading: boolean;
  error: string | null;
  balanceError: string | null;
};

const privyConfig: PrivyClientConfig = {
  defaultChain: polygonAmoy,
  supportedChains: [polygonAmoy],
  // Privy rejects an empty list; Firebase remains the only invoked login flow.
  loginMethods: ["email"],
  embeddedWallets: {
    ethereum: { createOnLogin: "off" },
  },
};

const publicClient = createPublicClient({
  chain: polygonAmoy,
  transport: http(
    import.meta.env.VITE_POLYGON_AMOY_RPC_URL ||
      "https://rpc-amoy.polygon.technology",
  ),
});

export function EmbeddedWalletProvider(props: {
  controller: SessionController | null;
  children: ReactNode;
}) {
  const appId = import.meta.env.VITE_PRIVY_APP_ID;
  if (!props.controller || !appId) {
    return (
      <EmbeddedWalletContext.Provider value={notConfigured}>
        {props.children}
      </EmbeddedWalletContext.Provider>
    );
  }

  return (
    <PrivyProvider appId={appId} config={privyConfig}>
      <EmbeddedWalletBridge controller={props.controller}>
        {props.children}
      </EmbeddedWalletBridge>
    </PrivyProvider>
  );
}

function EmbeddedWalletBridge(props: {
  controller: SessionController;
  children: ReactNode;
}) {
  const sessionState = useSyncExternalStore(
    props.controller.subscribe,
    props.controller.getState,
  );
  const player =
    sessionState.status === "ready" || sessionState.status === "onboarding"
      ? sessionState.me.player
      : null;
  const request = useMemo(
    () =>
      createAuthenticatedApiRequest({
        getToken: (forceRefresh) =>
          props.controller.getAccessToken(forceRefresh),
      }),
    [props.controller],
  );
  const [walletState, setWalletState] = useState<WalletRuntimeState>({
    ...EMPTY_WALLET_STATE,
  });
  const [retryToken, setRetryToken] = useState(0);
  const processing = useRef(false);
  const operationSequence = useRef(0);
  const creationRequestedFor = useRef<string | null>(null);
  const { ready: privyReady, authenticated, user } = usePrivy();
  const { ready: walletsReady, wallets } = useWallets();
  const { createWallet } = useCreateWallet();
  const { sendTransaction } = useSendTransaction();
  const walletsRef = useRef(wallets);
  const userRef = useRef(user);
  walletsRef.current = wallets;
  userRef.current = user;

  const setExternalToken = useCallback(async () => {
    if (!player) return undefined;
    try {
      const result = await request<{ token: string }>(
        "/v1/wallet/embedded-auth",
        { method: "POST" },
      );
      return result.token;
    } catch (error) {
      setWalletState((current) => ({
        ...current,
        error: errorMessage(error),
      }));
      return undefined;
    }
  }, [player, request]);

  useSubscribeToJwtAuthWithFlag({
    enabled: true,
    isAuthenticated: Boolean(player),
    isLoading: sessionState.status === "loading",
    getExternalJwt: setExternalToken,
    onError: (error) =>
      setWalletState((current) => ({
        ...current,
        error: errorMessage(error),
      })),
  });

  useEffect(() => {
    if (!player) {
      operationSequence.current += 1;
      processing.current = false;
      creationRequestedFor.current = null;
      setWalletState({ ...EMPTY_WALLET_STATE });
      return;
    }
    if (
      !privyReady ||
      !authenticated ||
      !user ||
      !walletsReady ||
      processing.current
    )
      return;

    let active = true;
    processing.current = true;
    const operationId = ++operationSequence.current;
    setWalletState((current) => ({ ...current, loading: true, error: null }));

    const currentPlayerId = player.id;
    const isCurrentSession = () => {
      const current = props.controller.getState();
      return (
        (current.status === "ready" || current.status === "onboarding") &&
        current.me.player.id === currentPlayerId
      );
    };

    void (async () => {
      try {
        const status = await request<WalletBindingStatus>("/v1/wallet/status");
        if (!active || !isCurrentSession()) return;

        const currentWallets = walletsRef.current;
        const embeddedWallet = currentWallets.find(
          (wallet) => wallet.walletClientType === "privy",
        );
        const linkedWallet = currentWallets.find(
          (wallet) => wallet.linked && wallet.walletClientType !== "privy",
        );
        const hasLinkedWallet = Boolean(
          userRef.current?.linkedAccounts.some(
            (account) =>
              account.type === "wallet" || account.type === "smart_wallet",
          ),
        );
        const decision = chooseWalletProvisioningAction({
          verifiedAddress:
            status.verified && status.address ? status.address : null,
          embeddedAddress: embeddedWallet?.address ?? null,
          linkedAddress: linkedWallet?.address ?? null,
          hasLinkedWallet,
        });

        if (decision.kind === "reuse-bound") {
          setWalletState((current) => ({
            ...current,
            address: decision.address,
            source:
              embeddedWallet &&
              sameAddress(embeddedWallet.address, decision.address)
                ? "embedded"
                : "existing",
            loading: false,
            error: null,
          }));
          return;
        }

        let candidate: ConnectedWallet | undefined;
        if (decision.kind === "bind-existing") {
          candidate = currentWallets.find((wallet) =>
            sameAddress(wallet.address, decision.address),
          );
        } else if (decision.kind === "wait-for-existing") {
          throw new Error(
            "An existing wallet is linked to this account but is not connected. Connect it from Wallet Setup to preserve the existing address.",
          );
        } else {
          if (creationRequestedFor.current === currentPlayerId) {
            throw new Error(
              "Your embedded wallet is still syncing. Reload this page if it does not appear shortly.",
            );
          }
          creationRequestedFor.current = currentPlayerId;
          const created = await createWallet();
          if (!active || !isCurrentSession()) return;
          setWalletState((current) => ({
            ...current,
            address: created.address,
            source: "embedded",
            loading: true,
          }));
          for (let attempt = 0; attempt < 20 && active; attempt += 1) {
            candidate = walletsRef.current.find(
              (wallet) =>
                wallet.walletClientType === "privy" &&
                sameAddress(wallet.address, created.address),
            );
            if (candidate) break;
            await new Promise((resolve) => window.setTimeout(resolve, 150));
          }
        }

        if (!candidate) {
          throw new Error(
            "The linked wallet is not available for signing. No duplicate wallet was created.",
          );
        }
        if (!active || !isCurrentSession()) return;

        await candidate.switchChain(POLYGON_AMOY_CHAIN_ID);
        const nonce = await request<SiweNonceResponse>(
          "/v1/wallet/siwe/nonce",
          {
            method: "POST",
            body: JSON.stringify({ address: candidate.address }),
          },
        );
        const signature = await candidate.sign(nonce.message);
        const verified = await request<WalletBindingStatus>(
          "/v1/wallet/siwe/verify",
          {
            method: "POST",
            body: JSON.stringify({ message: nonce.message, signature }),
          },
        );
        if (
          !verified.verified ||
          !verified.address ||
          !sameAddress(verified.address, candidate.address)
        ) {
          throw new Error(
            "The server could not verify ownership of the linked wallet.",
          );
        }
        if (!active || !isCurrentSession()) return;
        const verifiedAddress = verified.address;
        setWalletState((current) => ({
          ...current,
          address: verifiedAddress,
          source:
            candidate?.walletClientType === "privy" ? "embedded" : "linked",
          loading: false,
          error: null,
        }));
      } catch (error) {
        if (active && isCurrentSession()) {
          setWalletState((current) => ({
            ...current,
            loading: false,
            error: errorMessage(error),
          }));
        }
      } finally {
        if (operationSequence.current === operationId) {
          processing.current = false;
          if (!active && isCurrentSession()) {
            setRetryToken((current) => current + 1);
          }
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [
    authenticated,
    createWallet,
    player,
    privyReady,
    props.controller,
    request,
    retryToken,
    user?.id,
    wallets,
    walletsReady,
  ]);

  useEffect(() => {
    const address = walletState.address;
    if (!address) return;
    let active = true;
    const refreshBalance = async () => {
      try {
        const balance = await publicClient.getBalance({
          address: getAddress(address),
        });
        if (active) {
          setWalletState((current) => ({
            ...current,
            balance: formatPolBalance(balance),
            balanceError: null,
          }));
        }
      } catch (error) {
        if (active) {
          setWalletState((current) => ({
            ...current,
            balanceError: errorMessage(error),
          }));
        }
      }
    };
    void refreshBalance();
    const timer = window.setInterval(() => void refreshBalance(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [walletState.address]);

  const sponsorPurchase = useCallback(
    async (
      intent: SponsoredPurchaseTransaction,
      quote: AuthoritativePurchaseQuote,
    ) => {
      const routerAddress = import.meta.env
        .VITE_FROSTBOUND_PAYMENT_ROUTER_ADDRESS;
      if (!walletState.address || walletState.source !== "embedded") {
        throw new Error(
          "Sponsored purchases require your verified embedded wallet.",
        );
      }
      if (!routerAddress) {
        throw new Error(
          "The approved payment router is not configured in this client.",
        );
      }
      assertApprovedSponsoredPurchase({
        intent,
        quote,
        walletAddress: walletState.address,
        routerAddress,
      });
      const result = await sendTransaction(
        {
          to: intent.to,
          data: intent.data,
          value: BigInt(intent.valueWei),
          chainId: POLYGON_AMOY_CHAIN_ID,
        },
        { address: walletState.address, sponsor: true },
      );
      return result.hash;
    },
    [sendTransaction, walletState.address, walletState.source],
  );

  const value = useMemo<EmbeddedWalletState>(
    () => ({
      configured: true,
      ...walletState,
      sponsorPurchase,
    }),
    [sponsorPurchase, walletState],
  );

  return (
    <EmbeddedWalletContext.Provider value={value}>
      {props.children}
    </EmbeddedWalletContext.Provider>
  );
}

function sameAddress(left: string, right: string): boolean {
  try {
    return getAddress(left) === getAddress(right);
  } catch {
    return false;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "The embedded wallet request could not be completed.";
}
