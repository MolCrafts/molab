import { describe, expect, it } from "@rstest/core";
import { attempt, run } from "@/app/renderers/experiment/__fixtures__/runs";
import { runFacts } from "@/app/renderers/experiment/runFacts";
import type { RunSummary } from "@/app/types";
import {
  attentionGroups,
  computeSeconds,
  endedCount,
  groupingParameters,
  medianSeconds,
  timeLeft,
  varyingParameters,
} from "./scopeOverview";

const NOW = Date.parse("2026-03-01T13:00:00Z");
const at = (seconds: number): string => new Date(NOW - seconds * 1000).toISOString();

/** A run that took `seconds`, ending now. */
const took = (
  id: string,
  status: string,
  seconds: number,
  extra: Partial<RunSummary> = {},
  parameters: Record<string, unknown> = {},
) => runFacts(run(id, parameters, [attempt("e01", status, at(seconds), at(0))], extra), NOW);
const live = (id: string, seconds: number) =>
  runFacts(run(id, {}, [attempt("e01", "running", at(seconds), null)]), NOW);
const waiting = (id: string) => runFacts(run(id, {}, []), NOW);

describe("times of a scope", () => {
  it("sums every attempt and takes the median of the runs that reached an end", () => {
    const facts = [
      took("a", "succeeded", 10),
      took("b", "succeeded", 30),
      took("c", "failed", 1),
      waiting("d"),
    ];
    expect(computeSeconds(facts)).toBe(41);
    expect(medianSeconds(facts)).toBe(20);
    expect(endedCount(facts)).toBe(3);
    expect(computeSeconds([waiting("d")])).toBeNull();
  });

  it("shares the waiting work among the runs in flight", () => {
    const done = took("a", "succeeded", 100);
    // 40 s + 60 s still running, 2 × 100 s waiting, two at a time.
    expect(timeLeft([done, live("b", 60), live("c", 40), waiting("d"), waiting("e")])).toBe(150);
    // Never less than the longest one alone.
    expect(timeLeft([done, live("b", 0), live("c", 90)])).toBe(100);
  });

  it("gives no estimate without a run in flight or a finished one to go by", () => {
    expect(timeLeft([took("a", "succeeded", 100), waiting("b")])).toBeNull();
    expect(timeLeft([live("a", 10), waiting("b")])).toBeNull();
    const elsewhere = { ...live("b", 10), run: { ...live("b", 10).run, experimentId: "other" } };
    expect(timeLeft([took("a", "succeeded", 100), elsewhere])).toBeNull();
  });
});

describe("attentionGroups", () => {
  it("keeps a failure until it is resolved, and a stopped run until another replaces it", () => {
    const groups = attentionGroups([
      took("open", "failed", 1, { attention: "open" }),
      took("resolved", "failed", 1, { attention: "resolved" }),
      took("lost", "interrupted", 1, {
        attention: "open",
        supersededBy: { runId: "x", status: "succeeded" },
      }),
      took("limit", "stopped", 1),
      took("replaced", "stopped", 1, { supersededBy: { runId: "x", status: "succeeded" } }),
      took("fine", "succeeded", 1),
    ]);
    expect(groups.map(({ status, facts }) => [status, facts.map((fact) => fact.id)])).toEqual([
      ["failed", ["open"]],
      ["interrupted", ["lost"]],
      ["stopped", ["limit"]],
    ]);
  });
});

describe("parameters of a sweep", () => {
  it("groups by the ones whose values several runs share", () => {
    const facts = [0, 1, 2, 3].map((index) =>
      took(
        `r${index}`,
        "succeeded",
        1,
        {},
        {
          density: index % 2,
          seed: index,
          job: `68${index}`,
          steps: 100,
        },
      ),
    );
    expect(varyingParameters(facts).map((entry) => entry.key)).toEqual(["density", "seed"]);
    expect(groupingParameters(facts).map((entry) => entry.key)).toEqual(["density"]);
  });
});
