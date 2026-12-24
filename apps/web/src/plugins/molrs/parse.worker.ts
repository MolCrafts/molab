/** A Web Worker that runs `parseSource`; `parse-pool.ts` owns the protocol. */

// First: the chunk base must be set before anything loads a chunk.
import "./worker-public-path";
import { type ParseJob, parseSource } from "./parse";

interface WorkerScope {
  onmessage: ((event: MessageEvent<{ id: number; job: ParseJob }>) => void) | null;
  postMessage: (message: unknown) => void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { id, job } = event.data;
  parseSource(job).then(
    (records) => scope.postMessage({ id, records }),
    (error: unknown) =>
      scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) }),
  );
};
