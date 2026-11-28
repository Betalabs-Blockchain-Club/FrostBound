import type {
  TreeContributionRequest,
  TreeContributionResult,
  TreeState,
} from "@frostbound/contracts";
import { requestApi } from "../../lib/api.js";

export async function fetchTreeState(): Promise<TreeState> {
  const response = await requestApi<TreeState>("/v1/tree/state");
  return response.data;
}

export async function submitTreeContribution(
  payload: TreeContributionRequest,
): Promise<TreeContributionResult> {
  const response = await requestApi<TreeContributionResult>(
    "/v1/tree/contributions",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return response.data;
}
