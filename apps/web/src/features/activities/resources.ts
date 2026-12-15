import {
  AUTHORITATIVE_RESOURCES,
  RESOURCE_TYPES,
  type ResourceBalance,
  type ResourceType,
} from "@frostbound/contracts";

const ICONS: Record<ResourceType, string> = { snowflakes: "❄️" };

export function resourceInfo(resource: string) {
  const definition = AUTHORITATIVE_RESOURCES.find((r) => r.id === resource);
  return {
    icon: ICONS[resource as ResourceType] ?? "✨",
    label: definition?.label ?? resource,
    description: definition?.description ?? "",
  };
}

/** Every resource type in catalogue order, using the server's quantities. */
export function orderedBalances(
  balances: readonly ResourceBalance[],
): ResourceBalance[] {
  return RESOURCE_TYPES.map((resource) => ({
    resource,
    quantity: balances.find((b) => b.resource === resource)?.quantity ?? 0,
  }));
}

export function formatRewards(rewards: readonly ResourceBalance[]): string {
  return rewards
    .map((r) => `+${r.quantity} ${resourceInfo(r.resource).label}`)
    .join(", ");
}
