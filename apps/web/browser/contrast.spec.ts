import { expect, test } from "@playwright/test";
import { measureIncomplete } from "./contrast";

test("C8.1 measures the painted backdrop of exposed glyphs even when the element center is covered", async ({
  page,
}) => {
  await page.setContent(`<style>
    body { font: 20px sans-serif; color: black; background: white; }
    h2 { position: relative; width: max-content; font: inherit; }
    h2::after { content: ""; position: absolute; inset: 0 25%; background: black; pointer-events: none; }
    #unreadable { background: black; color: black; }
  </style><h2>Dashboard heading text</h2><span id="unreadable">Run failed</span>`);
  expect(await measureIncomplete(page, [["h2"], ["#unreadable"]])).toEqual([
    "color-contrast: Run failed measures 1.00:1 (requires 4.5:1)",
  ]);
});
