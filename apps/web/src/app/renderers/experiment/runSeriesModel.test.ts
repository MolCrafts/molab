import { describe, expect, it } from "@rstest/core";
import { attempt, run } from "./__fixtures__/runs";
import { seriesAttemptOf } from "./runSeriesModel";

describe("seriesAttemptOf", () => {
  it("reads the latest attempt that succeeded, else the latest", () => {
    expect(
      seriesAttemptOf(run("a", {}, [attempt("e01", "succeeded"), attempt("e02", "failed")])),
    ).toBe("e01");
    expect(
      seriesAttemptOf(run("b", {}, [attempt("e01", "failed"), attempt("e02", "running")])),
    ).toBe("e02");
    expect(seriesAttemptOf(run("c", {}, []))).toBeNull();
  });
});
