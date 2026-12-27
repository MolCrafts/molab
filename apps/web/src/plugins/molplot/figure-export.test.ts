import { describe, expect, it } from "@rstest/core";
import { figureDocument, figureSvg } from "./figure-export";
import { groupPanels } from "./figure-model";
import { DEFAULT_STYLE } from "./panel-data";
import { tableSeries } from "./table-series";

describe("figureDocument", () => {
  it("stands alone: its own data draws every line, named and titled", async () => {
    // A path with a character XML escapes, as attempt files may have.
    const series = tableSeries("out/a&b/msd.csv", "t,replica_1,replica_2\n0,0,0\n1,2,3\n2,4,6\n");
    const panels = groupPanels(series, "file", new Map()).map((panel) => ({
      panel,
      title: "msd",
    }));
    const document = figureDocument(panels, DEFAULT_STYLE);
    const svg = await figureSvg(JSON.parse(JSON.stringify(document)));
    expect(svg).toContain(">msd<");
    expect(svg).toContain(">t<");
    expect(svg).toContain(">replica_1<");
    expect(svg).toContain(">replica_2<");
    expect(svg).not.toContain("NaN");
    // biome-ignore lint/suspicious/noControlCharactersInRegex: XML 1.0 allows none of these.
    expect(svg).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/);
    expect(svg).not.toContain("raw");
  });
});
