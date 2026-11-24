import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type {
  DistributionAuditRecord,
  PlayerId,
  WalletClaimRecord,
} from "@frostbound/contracts";

export interface PersistedAllocationState {
  paused: boolean;
  nextNonce: number | null;
  claims: WalletClaimRecord[];
  queue: string[];
  auditLogs: DistributionAuditRecord[];
}

export interface DurableAllocationStore {
  isPaused(): boolean;
  setPaused(paused: boolean): void;
  getNextNonce(): number | null;
  setNextNonce(nonce: number): void;
  getClaimByPlayer(playerId: PlayerId): WalletClaimRecord | undefined;
  getClaimByOperationId(operationId: string): WalletClaimRecord | undefined;
  listClaims(): WalletClaimRecord[];
  upsertClaim(claim: WalletClaimRecord): void;
  enqueue(operationId: string): void;
  peekQueue(): string[];
  dequeue(operationId: string): void;
  appendAudit(record: DistributionAuditRecord): void;
  listAudits(): DistributionAuditRecord[];
}

class DurableAllocationStateMixin implements DurableAllocationStore {
  protected state: PersistedAllocationState;

  constructor(initial?: PersistedAllocationState) {
    this.state = initial ?? {
      paused: false,
      nextNonce: null,
      claims: [],
      queue: [],
      auditLogs: [],
    };
  }

  protected persist(): void {}

  isPaused(): boolean {
    return this.state.paused;
  }

  setPaused(paused: boolean): void {
    this.state.paused = paused;
    this.persist();
  }

  getNextNonce(): number | null {
    return this.state.nextNonce;
  }

  setNextNonce(nonce: number): void {
    this.state.nextNonce = nonce;
    this.persist();
  }

  getClaimByPlayer(playerId: PlayerId): WalletClaimRecord | undefined {
    return this.state.claims.find((c) => c.playerId === playerId);
  }

  getClaimByOperationId(operationId: string): WalletClaimRecord | undefined {
    return this.state.claims.find((c) => c.operationId === operationId);
  }

  listClaims(): WalletClaimRecord[] {
    return this.state.claims.map((c) => ({ ...c }));
  }

  upsertClaim(claim: WalletClaimRecord): void {
    const idx = this.state.claims.findIndex(
      (c) => c.operationId === claim.operationId,
    );
    if (idx >= 0) {
      this.state.claims[idx] = { ...claim };
    } else {
      this.state.claims.push({ ...claim });
    }
    this.persist();
  }

  enqueue(operationId: string): void {
    if (!this.state.queue.includes(operationId)) {
      this.state.queue.push(operationId);
      this.persist();
    }
  }

  peekQueue(): string[] {
    return [...this.state.queue];
  }

  dequeue(operationId: string): void {
    this.state.queue = this.state.queue.filter((id) => id !== operationId);
    this.persist();
  }

  appendAudit(record: DistributionAuditRecord): void {
    this.state.auditLogs.push({ ...record });
    this.persist();
  }

  listAudits(): DistributionAuditRecord[] {
    return this.state.auditLogs.map((a) => ({ ...a }));
  }
}

export class InMemoryDurableAllocationStore extends DurableAllocationStateMixin {}

/** File-backed durable store so queue, claims, and signer nonces survive worker restarts. */
export class JsonFileAllocationStore extends DurableAllocationStateMixin {
  constructor(private readonly filePath: string) {
    super(JsonFileAllocationStore.loadFromDisk(filePath));
  }

  private static loadFromDisk(filePath: string): PersistedAllocationState {
    try {
      const raw = readFileSync(filePath, "utf-8");
      return JSON.parse(raw) as PersistedAllocationState;
    } catch {
      return {
        paused: false,
        nextNonce: null,
        claims: [],
        queue: [],
        auditLogs: [],
      };
    }
  }

  protected override persist(): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), "utf-8");
  }
}
