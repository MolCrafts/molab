import { describe, expect, it } from "@rstest/core";

import { projectDocsOf } from "@/app/renderers/project/projectModel";

describe("projectDocsOf", () => {
  it("keeps the documents hosted on the project's own entities", () => {
    const notes = [
      { relPath: "1", hostPath: "p" },
      { relPath: "2", hostPath: "p/e" },
      { relPath: "3", hostPath: "other" },
      { relPath: "4" },
    ];
    expect(projectDocsOf(notes, ["p", "p/e", ""]).map((note) => note.relPath)).toEqual(["1", "2"]);
  });
});
