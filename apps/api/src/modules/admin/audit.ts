import { randomUUID } from "node:crypto";
import type { AdminAuditEvent, PlayerId } from "@frostbound/contracts";

export class AdminAuditService {
  private readonly events: AdminAuditEvent[] = [];

  record(input: Omit<AdminAuditEvent, "id">): AdminAuditEvent {
    const event: AdminAuditEvent = {
      id: `audit_${randomUUID()}`,
      ...input,
    };
    this.events.push(event);
    return { ...event };
  }

  list(): AdminAuditEvent[] {
    return this.events.map((event) => ({ ...event }));
  }

  recordAction(
    actorId: PlayerId,
    action: string,
    target: string,
    reason: string,
    timestamp: string,
  ): AdminAuditEvent {
    return this.record({ actorId, action, target, reason, timestamp });
  }
}
