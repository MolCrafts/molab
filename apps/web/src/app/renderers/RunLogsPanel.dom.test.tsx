import { describe, expect, it } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { RunLogsPanel } from "@/app/renderers/RunLogsPanel";
import { runKeys } from "@/app/state/entityQueries";
import type { ExecutionLogData, LogStream } from "@/app/state/executionLog";

const coords = { projectId: "p", experimentId: "x", runId: "r", executionId: "e01" };

const logData = (text: string, truncated = false): ExecutionLogData => ({
  text,
  nextOffset: text.length,
  size: text.length,
  eof: true,
  truncated,
  readWhileLive: false,
});

/** Render with each stream's log already in the cache, as a finished read leaves it. */
const renderFollowed = (
  logs: Partial<Record<LogStream, ExecutionLogData>>,
  props: { defaultStream?: LogStream; onOpenFile?: (path: string) => void; line?: number } = {},
) => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  for (const [stream, data] of Object.entries(logs)) {
    client.setQueryData(runKeys.log("p", "x", "r", "e01", stream as LogStream), data);
  }
  const wrap = (node: ReactNode) => (
    <QueryClientProvider client={client}>{node}</QueryClientProvider>
  );
  return renderWorkbench(
    wrap(<RunLogsPanel onStart={() => undefined} execution={coords} {...props} />),
  );
};

describe("RunLogsPanel", () => {
  it("offers stdout, stderr and run.log, opening on run.log", () => {
    const logs = {
      stdout: logData("epoch 1\n"),
      stderr: logData("warning: drift\n"),
      run: logData("attempt started\n"),
    };
    const run = renderFollowed(logs);
    expect(run.getByRole("button", { name: "stdout" })).toBeDefined();
    expect(run.getByRole("button", { name: "stderr" })).toBeDefined();
    expect(run.getByRole("button", { name: "run.log", pressed: true })).toBeDefined();
    expect(run.getByRole("list", { name: "Log lines" }).textContent).toContain("attempt started");
    run.unmount();
    const stderr = renderFollowed(logs, { defaultStream: "stderr" });
    expect(stderr.getByRole("button", { name: "stderr", pressed: true })).toBeDefined();
    expect(stderr.getByRole("listitem", { name: "Line 1, warning" }).textContent).toContain(
      "warning: drift",
    );
  });

  it("numbers lines, colours errors and warnings, and counts the stops", () => {
    const text = [
      "step 1",
      "WARNING: energy drift above threshold",
      "Traceback (most recent call last):",
      '  File "md.py", line 3',
      "NumericalInstability: drift exceeded",
    ].join("\n");
    const html = renderFollowed({ run: logData(text) });
    expect(html.getByRole("listitem", { name: "Line 5, error" }).textContent).toContain(
      "NumericalInstability",
    );
    expect(html.getByRole("listitem", { name: "Line 2, warning" }).textContent).toContain(
      "WARNING",
    );
    expect(html.getByText("1 error · 1 warning")).toBeDefined();
  });

  it("marks the line it was opened at", () => {
    const html = renderFollowed({ run: logData("a\nb\nc\n") }, { line: 2 });
    expect(html.getByRole("listitem", { name: "Line 2", current: "location" })).toBeDefined();
  });

  it("says when a stream captured nothing", () => {
    const empty = { stdout: logData(""), stderr: logData(""), run: logData("") };
    expect(
      renderFollowed(empty, { defaultStream: "stdout" }).getByText("Nothing in stdout."),
    ).toBeDefined();
    expect(renderFollowed(empty).getByText("Nothing in run.log.")).toBeDefined();
  });

  it("shows a loading state before the first read lands", () => {
    expect(renderFollowed({}).getByText("Loading logs…")).toBeDefined();
  });

  it("links the file when the head of a long log was dropped", () => {
    const html = renderFollowed(
      { run: logData("tail line\n", true) },
      { onOpenFile: () => undefined },
    );
    expect(html.getByText(/Showing the last 2 MB/)).toBeDefined();
    expect(html.getByRole("button", { name: "Open run.log" })).toBeDefined();
    expect(html.getByRole("listitem", { name: "Line 1" }).textContent).toContain("tail line");
  });
});
