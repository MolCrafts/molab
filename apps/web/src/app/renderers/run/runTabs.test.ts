import { describe, expect, it } from "@rstest/core";
import { runTabOf } from "./runTabs";

describe("runTabOf", () => {
  it("opens a contributed view only while a plugin provides it", () => {
    expect(runTabOf("molvis", [{ id: "molvis" }])).toBe("molvis");
    expect(runTabOf("molvis", [])).toBe("overview");
  });

  it("opens the Overview for no view and for a view nobody has", () => {
    expect(runTabOf(undefined)).toBe("overview");
    expect(runTabOf("logs")).toBe("overview");
    expect(runTabOf("files")).toBe("files");
  });
});
