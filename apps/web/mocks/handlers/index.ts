/**
 * Central export for all MSW mock handlers
 */

import { HttpResponse, http } from "msw";
import { assetHandlers } from "./assets";
import { authHandlers } from "./auth";
import { catalogHandlers } from "./catalog";
import { executionHandlers } from "./execution";
import { experimentHandlers } from "./experiments";
import { featureShowcaseHandlers } from "./feature_showcase";
import { molqHandlers } from "./molq";
import { projectMetricsHandlers } from "./project_metrics";
import { projectHandlers } from "./projects";
import { registryHandlers } from "./registry";
import { runHandlers } from "./runs";
import { sharingHandlers } from "./sharing";
import { targetsHandlers } from "./targets";
import { workspaceHandlers } from "./workspace";
import { workspaceTargetsHandlers } from "./workspace_targets";

const unsupportedMockApiHandler = http.all(/\/api\/.*/, ({ request }) =>
  HttpResponse.json(
    {
      detail: `No mock handler is registered for ${request.method} ${new URL(request.url).pathname}`,
    },
    { status: 501 },
  ),
);

/**
 * All mock handlers combined
 */
export const handlers = [
  ...authHandlers,
  ...sharingHandlers,
  ...assetHandlers,
  ...catalogHandlers,
  ...executionHandlers,
  ...experimentHandlers,
  ...featureShowcaseHandlers,
  ...molqHandlers,
  ...projectMetricsHandlers,
  ...projectHandlers,
  ...registryHandlers,
  ...runHandlers,
  ...targetsHandlers,
  ...workspaceTargetsHandlers,
  ...workspaceHandlers,
  unsupportedMockApiHandler,
];
