import { describe, expect, it } from "@rstest/core";
import { knowledgeListQueryOptions } from "./queries";

describe("knowledge queries", () => {
  it("keeps filtered and unfiltered inventories in separate cache entries", () => {
    expect(knowledgeListQueryOptions().queryKey).not.toEqual(
      knowledgeListQueryOptions({ tag: "simulation" }).queryKey,
    );
  });
});
