import { describe, expect, it } from "@rstest/core";
import { csvText } from "./csv";

describe("csvText", () => {
  it("quotes commas, quotes and line breaks, and leaves missing cells empty", () => {
    expect(
      csvText([
        ["a", "b"],
        ['say "x", y', null],
        ["1\n2", 0.5],
      ]),
    ).toBe('a,b\r\n"say ""x"", y",\r\n"1\n2",0.5\r\n');
  });
});
