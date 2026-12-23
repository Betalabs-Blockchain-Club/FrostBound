import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { encodeAbiParameters, type Hex } from "viem";
import {
  AMOY_EXPLORER,
  MAX_RECEIPTS_PER_TRANSACTION,
  type ChainOverview,
  type PendingReceipt,
  type PublishedTransaction,
} from "@frostbound/contracts";
import { ErrorState, LoadingState } from "../../components/ui/index.js";
import { AccessDeniedScreen } from "../app/AppShell.js";
import {
  ApiRequestError,
  type AuthenticatedApiRequest,
} from "../../lib/api.js";
import { chainApi } from "./api.js";
import {
  canPublish,
  clientsFor,
  ADMIN_DELAY_SECONDS,
  reviewBatch,
  deploymentBlocker,
  reviewDeployment,
  sendBatch,
  sendDeployment,
  waitForConfirmations,
  type BatchReview,
  type DeploymentReview,
} from "./transactions.js";
import {
  AMOY_CHAIN_PARAMS,
  findMetaMask,
  formatPol,
  friendlyError,
  logWalletError,
  WalletController,
  type Eip1193Provider,
} from "./wallet.js";
import "./chain.css";

const short = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener">
      {children} ↗
    </a>
  );
}

const Row = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => (
  <>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </>
);

/** Retries what the server cannot answer yet: its own node may be a block behind. */
async function patiently<T>(
  work: () => Promise<T>,
  retry: string[] = [
    "TRANSACTION_NOT_MINED",
    "CHAIN_UNAVAILABLE",
    "NOT_CONFIRMED",
  ],
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (
        attempt >= 8 ||
        !(error instanceof ApiRequestError) ||
        !retry.includes(error.code)
      )
        throw error;
      await sleep(3_000);
    }
  }
}

const UNSUBMITTED = "fb-chain-unsubmitted";
const loadUnsubmitted = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(UNSUBMITTED) ?? "[]") as string[];
  } catch {
    return [];
  }
};
const saveUnsubmitted = (hashes: string[]) => {
  try {
    localStorage.setItem(UNSUBMITTED, JSON.stringify(hashes));
  } catch {
    // Private mode: the page just cannot remember.
  }
};

export function useWallet(provider: Eip1193Provider | null) {
  const controller = useMemo(
    () =>
      new WalletController(provider, {
        memory:
          typeof sessionStorage === "undefined" ? undefined : sessionStorage,
      }),
    [provider],
  );
  useEffect(() => {
    void controller.restore();
    return () => controller.dispose();
  }, [controller]);
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
  );
  return { controller, state };
}

export function ChainScreen({
  request,
  provider = findMetaMask(),
  refreshMs = 10_000,
}: {
  request: AuthenticatedApiRequest;
  provider?: Eip1193Provider | null;
  refreshMs?: number;
}) {
  const api = useMemo(() => chainApi(request), [request]);
  const { controller, state: wallet } = useWallet(provider);
  const [overview, setOverview] = useState<ChainOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);

  const load = useCallback(async () => {
    try {
      setOverview(await api.overview());
      setLoadError(null);
    } catch (error) {
      if (
        error instanceof ApiRequestError &&
        error.code === "STAFF_ROLE_REQUIRED"
      )
        setDenied(true);
      else
        setLoadError(error instanceof Error ? error.message : "Unavailable.");
    }
  }, [api]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), refreshMs);
    return () => clearInterval(timer);
  }, [load, refreshMs]);

  if (denied)
    return (
      <AccessDeniedScreen
        title="Administrator access required"
        message="Only an administrator can deploy contracts and publish receipts."
      />
    );
  if (!overview && loadError)
    return <ErrorState message={loadError} onRetry={() => void load()} />;
  if (!overview) return <LoadingState label="Loading the Chain page…" />;

  const ready = wallet.status === "connected" && controller.onAmoy;
  return (
    <section className="fb-page fb-chain" aria-label="Chain">
      <header className="fb-chain__header">
        <div>
          <p className="fb-eyebrow">Administrator</p>
          <h1 className="fb-page-title">Chain</h1>
        </div>
        <p className="fb-chain__network">
          Polygon Amoy testnet · chain {overview.chainId}
        </p>
      </header>
      {loadError && (
        <p className="fb-inline-error" role="alert">
          {loadError}
        </p>
      )}
      {!overview.enabled && (
        <p className="fb-chain__notice" role="status">
          Purchase receipts are switched off on the server, so nothing is
          written to the pending list.
        </p>
      )}
      {!overview.rpcConfigured && (
        <p className="fb-chain__notice" role="status">
          The server has no Polygon Amoy RPC address, so it cannot check
          deployments or follow confirmations yet.
        </p>
      )}

      <WalletCard controller={controller} wallet={wallet} />
      <ContractCard
        overview={overview}
        provider={provider}
        wallet={wallet.address}
        ready={ready}
        balanceWei={wallet.balanceWei}
        api={api}
        refreshWallet={() => controller.refresh()}
        reload={load}
      />
      <PublisherCard overview={overview} />
      {overview.contractAddress && (
        <PublishCard
          overview={overview}
          provider={provider}
          wallet={wallet.address}
          ready={ready}
          balanceWei={wallet.balanceWei}
          api={api}
          refreshWallet={() => controller.refresh()}
          reload={load}
        />
      )}
      <Transactions overview={overview} />
    </section>
  );
}

function PublisherCard({ overview }: { overview: ChainOverview }) {
  const p = overview.publisher;
  return (
    <section className="fb-chain__card" aria-labelledby="fb-chain-publisher">
      <h2 id="fb-chain-publisher">Automatic publisher</h2>
      {!p ? (
        <p>
          Not configured. Set <code>RECEIPT_PUBLISHER_ADDRESS</code> to account
          2. Until then, receipts can only be published by hand below, from a
          wallet that holds the submitter role.
        </p>
      ) : (
        <>
          <p>
            {p.enabled
              ? `Pending receipts are published automatically, at most ${overview.maxPerTransaction} per transaction, by account 2. It can only publish receipts; it cannot administer the contract.`
              : p.state === "recording_off"
                ? "Account 2's address is set. Purchase receipts are switched off (PURCHASE_RECEIPTS_ENABLED), so the publisher is not running."
                : "Account 2's address is set. The automatic publisher is switched off (PURCHASE_RECEIPT_PUBLISHER_ENABLED), so nothing is published automatically yet."}
          </p>
          <dl className="fb-chain__facts">
            <Row label="Publisher address">
              <code title={p.address}>{p.address}</code>
            </Row>
            <Row label="Holds submitter role">
              {p.isSubmitter === null
                ? "Not checked yet"
                : p.isSubmitter
                  ? "Yes"
                  : "No"}
            </Row>
            <Row label="Last published">
              {p.lastPublishedAt
                ? new Date(p.lastPublishedAt).toLocaleString()
                : "Nothing yet"}
            </Row>
            {p.inFlight && (
              <Row label="Waiting for">
                <code title={p.inFlight}>{short(p.inFlight)}</code>
              </Row>
            )}
          </dl>
          {p.lastError && (
            <p className="fb-inline-error" role="alert">
              Last attempt failed: {p.lastError}
            </p>
          )}
        </>
      )}
    </section>
  );
}

function WalletCard({
  controller,
  wallet,
}: {
  controller: WalletController;
  wallet: ReturnType<WalletController["getSnapshot"]>;
}) {
  const [copied, setCopied] = useState(false);
  const wrong = wallet.status === "connected" && !controller.onAmoy;
  return (
    <section className="fb-chain__card" aria-labelledby="fb-chain-wallet">
      <h2 id="fb-chain-wallet">1 · Wallet</h2>
      {wallet.status === "unavailable" && (
        <>
          <p>
            MetaMask was not found in this browser. Install the MetaMask
            extension, then reload this page. FrostBound never asks for your
            recovery phrase or private key.
          </p>
          <Ext href="https://metamask.io/download/">Get MetaMask</Ext>
        </>
      )}
      {(wallet.status === "disconnected" || wallet.status === "connecting") && (
        <>
          <p>
            Connect the one MetaMask account that deploys, administers and
            publishes for FrostBound. MetaMask will ask you to approve; you sign
            nothing by connecting.
          </p>
          <button
            type="button"
            className="fb-chain__primary"
            disabled={wallet.status === "connecting"}
            onClick={() => void controller.connect()}
          >
            {wallet.status === "connecting"
              ? "Check MetaMask…"
              : "Connect MetaMask"}
          </button>
        </>
      )}
      {wallet.status === "connected" && wallet.address && (
        <>
          <dl className="fb-chain__facts">
            <Row label="Address">
              <code title={wallet.address}>{wallet.address}</code>{" "}
              <button
                type="button"
                className="fb-chain__link"
                onClick={() => {
                  void navigator.clipboard?.writeText(wallet.address!);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </Row>
            <Row label="Network">
              {wallet.chainId === AMOY_CHAIN_PARAMS_ID
                ? "Polygon Amoy (80002)"
                : `Chain ${wallet.chainId}`}
            </Row>
            <Row label="Balance">
              <strong data-testid="chain-balance">
                {wallet.balanceWei === null
                  ? "Loading…"
                  : formatPol(wallet.balanceWei)}
              </strong>{" "}
              <span className="fb-chain__muted">test POL, no real value</span>
            </Row>
          </dl>
          {wrong && (
            <div className="fb-chain__warning" role="alert">
              <p>
                MetaMask is on chain {wallet.chainId}. FrostBound works only on
                Polygon Amoy (80002), so nothing can be signed until you switch.
              </p>
              <button
                type="button"
                className="fb-chain__primary"
                onClick={() => void controller.switchToAmoy()}
              >
                Switch to Polygon Amoy
              </button>
            </div>
          )}
          <button
            type="button"
            className="fb-chain__secondary"
            onClick={() => void controller.disconnect()}
          >
            Disconnect
          </button>
        </>
      )}
      {wallet.error && (
        <p className="fb-inline-error" role="alert">
          {wallet.error}
        </p>
      )}
    </section>
  );
}
const AMOY_CHAIN_PARAMS_ID = Number(AMOY_CHAIN_PARAMS.chainId);

type Step =
  | "idle"
  | "estimating"
  | "ready"
  | "signing"
  | "mining"
  | "recording"
  | "done"
  | "error";

interface FlowProps {
  overview: ChainOverview;
  provider: Eip1193Provider | null;
  wallet: string | null;
  ready: boolean;
  balanceWei: bigint | null;
  api: ReturnType<typeof chainApi>;
  refreshWallet: () => Promise<void>;
  reload: () => Promise<void>;
}

function ContractCard(props: FlowProps) {
  const { overview, provider, wallet, ready, balanceWei, api } = props;
  const [review, setReview] = useState<DeploymentReview | null>(null);
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const [seen, setSeen] = useState(0);
  const deployed = overview.contractAddress;
  const blocker = deploymentBlocker(
    wallet,
    overview.expectedAdmin,
    overview.publisher?.address,
  );

  const prepare = async () => {
    if (!provider || !wallet) return;
    setError(null);
    setStep("estimating");
    try {
      setReview(
        await reviewDeployment(provider, wallet, {
          admin: overview.expectedAdmin,
          publisher: overview.publisher?.address,
        }),
      );
      setStep("ready");
    } catch (cause) {
      logWalletError("review deployment", cause);
      setError(friendlyError(cause));
      setStep("error");
    }
  };

  const deploy = async () => {
    if (!provider || !review || !wallet) return;
    setError(null);
    setStep("signing");
    try {
      const sent = await sendDeployment(provider, review);
      setHash(sent);
      setStep("mining");
      const { publicClient } = clientsFor(provider, wallet);
      const result = await waitForConfirmations(
        publicClient,
        sent,
        overview.confirmationsRequired,
        (progress) => setSeen(progress.confirmations),
      );
      if (result.state === "reverted")
        throw new Error(
          "The deployment was reverted on chain. Nothing was saved.",
        );
      setStep("recording");
      await patiently(() => api.recordDeployment(sent));
      await props.refreshWallet();
      await props.reload();
      setStep("done");
    } catch (cause) {
      logWalletError("deployment", cause);
      setError(
        cause instanceof ApiRequestError ? cause.message : friendlyError(cause),
      );
      setStep("error");
    }
  };

  const enough =
    !review || balanceWei === null || balanceWei >= review.quote.maxCostWei;
  const busy = ["estimating", "signing", "mining", "recording"].includes(step);

  return (
    <section className="fb-chain__card" aria-labelledby="fb-chain-contract">
      <h2 id="fb-chain-contract">2 · Receipt contract</h2>
      {deployed ? (
        <DeployedContract
          overview={overview}
          provider={provider}
          wallet={wallet}
        />
      ) : (
        <>
          <p>
            <strong>FrostBoundPurchaseReceipt</strong> records one public event
            for each Snowflake purchase. It holds no POL, tokens or player
            balances. Your connected wallet becomes its administrator and the
            account that publishes receipts. Review it, then confirm in
            MetaMask.
          </p>
          {blocker && !deployed && (
            <p className="fb-inline-error" role="alert">
              Deployment is blocked: {blocker}
            </p>
          )}
          {!review && (
            <button
              type="button"
              className="fb-chain__primary"
              disabled={!ready || busy || Boolean(blocker)}
              onClick={() => void prepare()}
            >
              {step === "estimating" ? "Estimating…" : "Review deployment"}
            </button>
          )}
          {!ready && (
            <p className="fb-chain__muted">
              Connect MetaMask on Polygon Amoy first.
            </p>
          )}
          {review && (
            <div className="fb-chain__review" aria-label="Deployment review">
              <h3>Review before you sign</h3>
              <dl className="fb-chain__facts">
                <Row label="Contract">{review.contractName}</Row>
                <Row label="Network">Polygon Amoy · chain {review.chainId}</Row>
                <Row label="Deploying wallet">
                  <code>{review.wallet}</code>
                </Row>
                <Row label="Constructor: admin">
                  <code>{review.constructorArguments.admin}</code>{" "}
                  (administrator, account 1: admin and pauser)
                </Row>
                <Row label="Constructor: submitter">
                  <code>{review.constructorArguments.submitter}</code>{" "}
                  (automatic publisher, account 2: submitter role only)
                </Row>
                <Row label="Constructor: admin change delay">
                  {review.constructorArguments.adminDelaySeconds / 86_400} day
                </Row>
                <Row label="Bytecode hash">
                  <code title={review.bytecodeHash}>
                    {short(review.bytecodeHash)}
                  </code>
                </Row>
                <Row label="Compiler">solc {review.compiler}</Row>
                <Row label="Gas estimate">
                  {review.quote.gas.toString()} gas
                </Row>
                <Row label="Maximum cost">
                  <strong>{formatPol(review.quote.maxCostWei)}</strong>{" "}
                  <span className="fb-chain__muted">
                    (gas limit {review.quote.gasLimit.toString()} at the current
                    fee; MetaMask may adjust it)
                  </span>
                </Row>
              </dl>
              {!enough && (
                <p className="fb-inline-error" role="alert">
                  This wallet holds {formatPol(balanceWei!)}, less than the
                  maximum cost. Add test POL from a faucet first.
                </p>
              )}
              <div className="fb-chain__actions">
                <button
                  type="button"
                  className="fb-chain__primary"
                  disabled={!ready || !enough || busy}
                  onClick={() => void deploy()}
                >
                  {step === "signing"
                    ? "Confirm in MetaMask…"
                    : "Deploy to Polygon Amoy"}
                </button>
                <button
                  type="button"
                  className="fb-chain__secondary"
                  disabled={busy}
                  onClick={() => {
                    setReview(null);
                    setStep("idle");
                    setError(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          {hash && (
            <p role="status">
              Transaction{" "}
              <Ext href={`${AMOY_EXPLORER}/tx/${hash}`}>
                <code>{short(hash)}</code>
              </Ext>
              {step === "mining" &&
                ` · ${Math.min(seen, overview.confirmationsRequired)} of ${overview.confirmationsRequired} confirmations`}
              {step === "recording" && " · saving after the server checks it…"}
              {step === "done" && " · saved"}
            </p>
          )}
          {error && (
            <p className="fb-inline-error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}

function DeployedContract({
  overview,
  provider,
  wallet,
}: {
  overview: ChainOverview;
  provider: Eip1193Provider | null;
  wallet: string | null;
}) {
  const d = overview.deployment;
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    setAllowed(null);
    if (!provider || !wallet || !overview.contractAddress) return;
    void canPublish(provider, wallet, overview.contractAddress).then(
      setAllowed,
      () => setAllowed(null),
    );
  }, [provider, wallet, overview.contractAddress]);
  // The constructor arguments Polygonscan asks for, without the 0x.
  const constructorArgs = d
    ? encodeAbiParameters(
        [{ type: "address" }, { type: "address" }, { type: "uint48" }],
        [d.deployer as Hex, d.deployer as Hex, ADMIN_DELAY_SECONDS],
      ).slice(2)
    : null;
  return (
    <>
      <dl className="fb-chain__facts">
        <Row label="Address">
          <code>{overview.contractAddress}</code>{" "}
          <Ext href={overview.contractUrl!}>Polygonscan</Ext>
        </Row>
        <Row label="Source">
          {overview.contractSource === "environment"
            ? "Set in the server settings (PURCHASE_RECEIPT_CONTRACT_ADDRESS)"
            : "Deployed from this page and verified by the server"}
        </Row>
        {d && (
          <>
            <Row label="Deploy transaction">
              <Ext href={d.transactionUrl}>
                <code>{short(d.transactionHash)}</code>
              </Ext>
            </Row>
            <Row label="Deployer and administrator">
              <code>{d.deployer}</code>
            </Row>
            <Row label="Block">{d.blockNumber}</Row>
          </>
        )}
        <Row label="State">
          {overview.paused === null
            ? "Unknown"
            : overview.paused
              ? "Paused"
              : "Accepting receipts"}
        </Row>
        {wallet && (
          <Row label="This wallet can publish">
            {allowed === null ? "Checking…" : allowed ? "Yes" : "No"}
          </Row>
        )}
      </dl>
      {allowed === false && (
        <p className="fb-inline-error" role="alert">
          The connected wallet does not hold the submitter role on this
          contract. Connect the wallet that deployed it.
        </p>
      )}
      <details className="fb-chain__verify">
        <summary>Verify the source on Polygonscan</summary>
        <ol>
          <li>
            Open{" "}
            <Ext href={`${overview.contractUrl}#code`}>
              the contract’s Code tab
            </Ext>{" "}
            and choose <em>Verify and Publish</em>.
          </li>
          <li>
            Compiler type <strong>Solidity (Standard-Json-Input)</strong>,
            version <strong>v0.8.28+commit.7893614a</strong>, licence{" "}
            <strong>MIT</strong>.
          </li>
          <li>
            Upload{" "}
            <a
              href="/contracts/FrostBoundPurchaseReceipt.standard-input.json"
              download
            >
              FrostBoundPurchaseReceipt.standard-input.json
            </a>{" "}
            and choose the contract <code>FrostBoundPurchaseReceipt</code>.
          </li>
          {constructorArgs && (
            <li>
              Constructor arguments (ABI-encoded):
              <code className="fb-chain__block">{constructorArgs}</code>
            </li>
          )}
        </ol>
      </details>
    </>
  );
}

function selectable(
  receipt: PendingReceipt,
  chosen: PendingReceipt[],
  max: number,
): string | null {
  if (chosen.some((c) => c.receiptId === receipt.receiptId)) return null;
  if (receipt.blocked) return receipt.blocked;
  if (receipt.kind === "refund")
    return chosen.length ? "A refund is published on its own" : null;
  if (chosen.some((c) => c.kind === "refund"))
    return "A refund is published on its own";
  return chosen.length >= max ? `At most ${max} per transaction` : null;
}

function PublishCard(props: FlowProps) {
  const { overview, provider, wallet, ready, balanceWei, api } = props;
  const max = overview.maxPerTransaction || MAX_RECEIPTS_PER_TRANSACTION;
  const [selected, setSelected] = useState<string[]>([]);
  const [batch, setBatch] = useState<BatchReview | null>(null);
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const [seen, setSeen] = useState(0);
  const [unsent, setUnsent] = useState<string[]>(loadUnsubmitted);
  const [manual, setManual] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  // Receipts that left the pending list cannot stay selected.
  const pendingIds = overview.pending.map((r) => r.receiptId).join();
  useEffect(() => {
    const live = new Set(overview.pending.map((r) => r.receiptId));
    setSelected((now) => now.filter((id) => live.has(id)));
  }, [pendingIds]);

  const chosen = selected
    .map((id) => overview.pending.find((r) => r.receiptId === id))
    .filter((r): r is PendingReceipt => Boolean(r));
  const busy = ["estimating", "signing", "mining", "recording"].includes(step);
  const toggle = (id: string) => {
    setBatch(null);
    setStep("idle");
    setSelected((now) =>
      now.includes(id) ? now.filter((x) => x !== id) : [...now, id],
    );
  };
  const oldest = () => {
    setBatch(null);
    setStep("idle");
    const next: PendingReceipt[] = [];
    for (const r of overview.pending)
      if (r.kind === "purchase" && !r.blocked && next.length < max)
        next.push(r);
    setSelected(next.map((r) => r.receiptId));
  };

  const prepare = async () => {
    if (!provider || !wallet || !overview.contractAddress) return;
    setError(null);
    setStep("estimating");
    try {
      setBatch(
        await reviewBatch(provider, wallet, overview.contractAddress, chosen),
      );
      setStep("ready");
    } catch (cause) {
      logWalletError("review publishing batch", cause);
      setError(
        `MetaMask was not asked. The estimate failed, so the contract would refuse this: ${friendlyError(cause)}`,
      );
      setStep("error");
    }
  };

  const record = async (sent: string) => {
    setStep("recording");
    try {
      await patiently(() => api.submitTransaction(sent));
      const left = loadUnsubmitted().filter((h) => h !== sent);
      saveUnsubmitted(left);
      setUnsent(left);
      setSelected([]);
      setBatch(null);
      await props.refreshWallet();
      await props.reload();
      setStep("done");
    } catch (cause) {
      logWalletError("record published batch", cause);
      setError(
        cause instanceof ApiRequestError ? cause.message : friendlyError(cause),
      );
      setStep("error");
    }
  };

  const publish = async () => {
    if (!provider || !batch || !wallet) return;
    setError(null);
    setStep("signing");
    try {
      const sent = await sendBatch(provider, batch);
      setHash(sent);
      // Kept until the server has it, in case this page is closed.
      const next = [...loadUnsubmitted(), sent];
      saveUnsubmitted(next);
      setUnsent(next);
      setStep("mining");
      abort.current = new AbortController();
      const { publicClient } = clientsFor(provider, wallet);
      const mined = await waitForConfirmations(
        publicClient,
        sent as Hex,
        1,
        (p) => setSeen(p.confirmations),
        {
          signal: abort.current.signal,
        },
      );
      if (mined.state === "reverted") {
        const left = loadUnsubmitted().filter((h) => h !== sent);
        saveUnsubmitted(left);
        setUnsent(left);
        throw new Error(
          "The transaction was reverted on chain. The receipts are still pending.",
        );
      }
      await record(sent);
    } catch (cause) {
      logWalletError("publishing", cause);
      setError(
        cause instanceof ApiRequestError ? cause.message : friendlyError(cause),
      );
      setStep("error");
    }
  };

  const enough =
    !batch || balanceWei === null || balanceWei >= batch.quote.maxCostWei;
  return (
    <section className="fb-chain__card" aria-labelledby="fb-chain-publish">
      <h2 id="fb-chain-publish">3 · Publish receipts</h2>
      <p>
        {overview.pendingTotal === 0
          ? "No receipts are waiting."
          : `${overview.pendingTotal} receipt${overview.pendingTotal === 1 ? " is" : "s are"} pending. Players see them as Pending until your transaction has ${overview.confirmationsRequired} confirmations.`}{" "}
        Up to {max} purchases go in one transaction.
      </p>
      {overview.paused && (
        <p className="fb-inline-error" role="alert">
          The contract is paused, so it will refuse new receipts.
        </p>
      )}
      {overview.pending.length > 0 && (
        <>
          <div className="fb-chain__actions">
            <button
              type="button"
              className="fb-chain__secondary"
              disabled={busy}
              onClick={oldest}
            >
              Select oldest {max}
            </button>
            <button
              type="button"
              className="fb-chain__secondary"
              disabled={busy || !selected.length}
              onClick={() => {
                setSelected([]);
                setBatch(null);
                setStep("idle");
              }}
            >
              Clear
            </button>
            <span className="fb-chain__muted" aria-live="polite">
              {chosen.length} of {max} selected
            </span>
          </div>
          <ul className="fb-chain__pending" aria-label="Pending receipts">
            {overview.pending.map((r) => {
              const isChosen = selected.includes(r.receiptId);
              const why = isChosen ? null : selectable(r, chosen, max);
              return (
                <li key={r.receiptId} className={isChosen ? "is-chosen" : ""}>
                  <label>
                    <input
                      type="checkbox"
                      checked={isChosen}
                      disabled={busy || Boolean(why)}
                      onChange={() => toggle(r.receiptId)}
                    />
                    <span>
                      <strong>{r.itemName}</strong>
                      {r.kind === "refund" && <em> · refund</em>} ·{" "}
                      {r.snowflakes} Snowflakes
                    </span>
                    <time dateTime={r.createdAt}>
                      {new Date(r.createdAt).toLocaleString(undefined, {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </time>
                  </label>
                  {why && !isChosen && <small>{why}</small>}
                </li>
              );
            })}
          </ul>
          {overview.pendingTotal > overview.pending.length && (
            <p className="fb-chain__muted">
              Showing the oldest {overview.pending.length} of{" "}
              {overview.pendingTotal}.
            </p>
          )}
          {!batch && (
            <button
              type="button"
              className="fb-chain__primary"
              disabled={!ready || !chosen.length || busy}
              onClick={() => void prepare()}
            >
              {step === "estimating"
                ? "Estimating…"
                : `Review ${chosen.length || ""} receipt${chosen.length === 1 ? "" : "s"}`.replace(
                    "  ",
                    " ",
                  )}
            </button>
          )}
        </>
      )}
      {batch && (
        <div className="fb-chain__review" aria-label="Publishing review">
          <h3>Review before you sign</h3>
          <dl className="fb-chain__facts">
            <Row label="Receipts">
              <strong>{batch.receipts.length}</strong> in one transaction (limit{" "}
              {max})
            </Row>
            <Row label="Snowflakes">{batch.snowflakes} in total</Row>
            <Row label="Contract">
              <code>{short(batch.contract)}</code> · {batch.functionName}
            </Row>
            <Row label="Signing wallet">
              <code>{short(batch.wallet)}</code>
            </Row>
            <Row label="Gas estimate">{batch.quote.gas.toString()} gas</Row>
            <Row label="Maximum cost">
              <strong>{formatPol(batch.quote.maxCostWei)}</strong>
            </Row>
          </dl>
          <ol className="fb-chain__batch">
            {batch.receipts.map((r) => (
              <li key={r.receiptId}>
                {r.itemName} · {r.snowflakes} Snowflakes ·{" "}
                <code title={r.receiptId}>{short(r.receiptId)}</code>
              </li>
            ))}
          </ol>
          {!enough && (
            <p className="fb-inline-error" role="alert">
              This wallet holds {formatPol(balanceWei!)}, less than the maximum
              cost of this transaction.
            </p>
          )}
          <div className="fb-chain__actions">
            <button
              type="button"
              className="fb-chain__primary"
              disabled={!ready || !enough || busy}
              onClick={() => void publish()}
            >
              {step === "signing" ? "Confirm in MetaMask…" : "Sign in MetaMask"}
            </button>
            <button
              type="button"
              className="fb-chain__secondary"
              disabled={busy}
              onClick={() => {
                setBatch(null);
                setStep("idle");
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {hash && (
        <p role="status">
          Transaction{" "}
          <Ext href={`${AMOY_EXPLORER}/tx/${hash}`}>
            <code>{short(hash)}</code>
          </Ext>
          {step === "mining" &&
            (seen
              ? ` · mined, ${seen} confirmation${seen === 1 ? "" : "s"}`
              : " · waiting to be mined…")}
          {step === "recording" && " · the server is checking it…"}
          {step === "done" &&
            " · recorded; the table below follows its confirmations"}
        </p>
      )}
      {error && (
        <p className="fb-inline-error" role="alert">
          {error}
        </p>
      )}
      {unsent.length > 0 && step !== "mining" && step !== "recording" && (
        <div className="fb-chain__warning" role="status">
          <p>
            A transaction was sent from this browser but the server has not
            recorded it yet. Submit it so its receipts are tracked.
          </p>
          {unsent.map((h) => (
            <button
              key={h}
              type="button"
              className="fb-chain__secondary"
              disabled={busy}
              onClick={() => void record(h)}
            >
              Submit <code>{short(h)}</code>
            </button>
          ))}
        </div>
      )}
      <details className="fb-chain__verify">
        <summary>Sent one already? Submit its hash</summary>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (/^0x[0-9a-fA-F]{64}$/.test(manual.trim())) {
              setHash(manual.trim());
              void record(manual.trim());
            }
          }}
        >
          <label>
            Transaction hash
            <input
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="0x…"
              spellCheck={false}
            />
          </label>
          <button
            type="submit"
            className="fb-chain__secondary"
            disabled={busy || !/^0x[0-9a-fA-F]{64}$/.test(manual.trim())}
          >
            Submit
          </button>
        </form>
      </details>
    </section>
  );
}

function Transactions({ overview }: { overview: ChainOverview }) {
  const label: Record<PublishedTransaction["status"], string> = {
    confirming: "Confirming",
    confirmed: "Confirmed",
    failed: "Failed",
    dropped: "Dropped",
  };
  return (
    <section className="fb-chain__card" aria-labelledby="fb-chain-history">
      <h2 id="fb-chain-history">4 · Published transactions</h2>
      {overview.transactions.length === 0 ? (
        <p>Nothing has been published yet.</p>
      ) : (
        <div className="fb-chain__scroll">
          <table>
            <thead>
              <tr>
                <th>Transaction</th>
                <th>Receipts</th>
                <th>Status</th>
                <th>Confirmations</th>
                <th>Sent</th>
              </tr>
            </thead>
            <tbody>
              {overview.transactions.map((t) => (
                <tr key={t.transactionHash}>
                  <td>
                    <Ext href={t.transactionUrl}>
                      <code>{short(t.transactionHash)}</code>
                    </Ext>
                    {t.lastError && <small> {t.lastError}</small>}
                  </td>
                  <td>{t.receiptCount}</td>
                  <td>
                    <span className={`fb-chain__status is-${t.status}`}>
                      {label[t.status]}
                    </span>
                  </td>
                  <td>
                    {t.confirmations === null
                      ? "—"
                      : `${Math.min(t.confirmations, overview.confirmationsRequired)} / ${overview.confirmationsRequired}`}
                  </td>
                  <td>
                    <time dateTime={t.submittedAt}>
                      {new Date(t.submittedAt).toLocaleString(undefined, {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
