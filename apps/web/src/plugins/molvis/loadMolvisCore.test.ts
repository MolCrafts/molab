import { describe, expect, it } from "@rstest/core";

import { directoryLoader } from "./loadMolvisCore";

describe("directoryLoader", () => {
  it("uses loadMrecSource when the stage exports it, else the previous export name", () => {
    const current = async () => {};
    const previous = async () => {};
    expect(directoryLoader({ loadMrecSource: current, loadZarrSource: previous })).toBe(current);
    expect(directoryLoader({ loadZarrSource: previous })).toBe(previous);
  });
});
