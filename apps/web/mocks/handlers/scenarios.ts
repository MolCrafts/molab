import { delay, HttpResponse, http } from "msw";
import { seedReviewProject } from "../db";
import { workspaceRoute } from "./workspaceRoute";

const inventory = workspaceRoute("/api/workspace/runs");
const failure = (detail: string, status = 500) => HttpResponse.json({ detail }, { status });

export function scenarioHandlers(scenario: string | null) {
  // The workbench retries a failed query once before showing the recovery action.
  let failures = 2;
  switch (scenario) {
    case "empty-project":
    case "grid":
      seedReviewProject(scenario === "grid");
      break;
    case "slow":
      return [
        http.get(
          inventory,
          async () => {
            await delay(6000);
          },
          { once: true },
        ),
      ];
    case "offline":
      return [http.get(inventory, () => failure("The run index could not be read."))];
    case "project-error":
      return [
        http.get(workspaceRoute("/api/projects/protein-folding/experiments"), () =>
          failures-- > 0 ? failure("The experiments could not be read.") : undefined,
        ),
      ];
    case "submit-error":
      return [
        http.post(/\/api\/.*\/executions$/, () =>
          failure("The scheduler rejected the selected account.", 502),
        ),
      ];
    case "conflict":
      return [
        http.post(
          workspaceRoute("/api/projects"),
          () => failure("Another user created this project. Choose a different name.", 409),
          { once: true },
        ),
      ];
    case "login":
      sessionStorage.removeItem("molab.mock.session");
      break;
  }
  return [];
}
