/**
 * MSW browser worker setup for development
 */

import { setupWorker } from "msw/browser";
import { handlers } from "./handlers";
import { scenarioHandlers } from "./handlers/scenarios";

export const worker = setupWorker(...handlers);

/**
 * Start the MSW worker
 */
export async function start() {
  worker.use(...scenarioHandlers(new URLSearchParams(window.location.search).get("mock")));
  return worker.start({
    onUnhandledFrame: "bypass",
  });
}
