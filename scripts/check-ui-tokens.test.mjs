import assert from "node:assert/strict";
import test from "node:test";
import { checkSource } from "./check-ui-tokens.mjs";

test("reject page dimensions in Griffel, JSX, media queries and chart specifications", () => {
	for (const snippet of [
		'const a = makeStyles({row: { minWidth: "330px" }})',
		'const a = {"@container (width >= 28rem)":{}}',
		"const a = { width: `calc(100% - 13px)` }",
		"const a = <Icon fontSize={14} />",
		"const a = <Chart height={wide ? 220 : 140} />",
		"const a = {axis:{labelPadding:8}}",
		"const a = {style:{opacity:0.6}}",
		"const PLOT_HEIGHT = 180",
		"window.setTimeout(done, 500)",
		"const LIST_LIMIT = 40",
		"const previewHeight = 180",
		"const a = window.innerWidth < 640",
		"node.style.opacity = 0.6",
		"const value = `$" + "{180}px`",
		"function plot({height = 180}){}",
		'const a = {transition:"opacity .15s"}',
	])
		assert.ok(checkSource("Tab.tsx", snippet).length, snippet);
	assert.ok(checkSource("panel.css", ".chart {height:180px}").length);
});

test("accept Fluent, shared tokens, structural sizing and domain arithmetic", () => {
	assert.deepEqual(
		checkSource(
			"Tab.tsx",
			`
  // a note about 12px
  const gap = tokens.spacingVerticalS;
  const box = { width:"100%", minHeight:0, opacity:1, padding:gap, height:ui.row.small };
  const centre = width / 2;
  const elapsed = 60 * 1000;
  const node = <Chart height={rows * plot.row.medium} />;
 `,
		),
		[],
	);
	assert.deepEqual(
		checkSource("panel.css", "/* 28px */ .chart {width:100%;margin:0}"),
		[],
	);
});
