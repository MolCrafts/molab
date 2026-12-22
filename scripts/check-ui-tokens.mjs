import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "@babel/parser";

const roots = [
	"apps/web/src",
	"apps/web/mocks",
	"apps/plugin/src",
	"apps/vsc-ext/webview",
	"apps/dsh/client",
];
// An explicit list keeps a new page-local "tokens" file from bypassing the gate.
const sources = new Set([
	"apps/web/src/lib/ui-tokens.ts",
	"apps/web/src/lib/chart-tokens.ts",
]);
// A standalone Molab checkout needs no companion repository. A joint audit
// explicitly includes the runtime packages and their own token modules.
if (process.argv.includes("--molcrafts-ui")) {
	const base = "../molcrafts-ui/packages";
	for (const pkg of ["ui", "vega", "vega-lite"])
		roots.push(`${base}/${pkg}/src`);
	for (const token of [
		"ui/src/preview/layout-tokens.ts",
		"ui/src/error/layout-tokens.ts",
		"vega/src/view-tokens.ts",
		"vega/src/preset-tokens.ts",
		"vega/src/preset.generated.ts",
		"vega-lite/src/layout-tokens.ts",
	])
		sources.add(`${base}/${token}`);
}
const length =
	/(?<![\w.])-?(?:\d*\.)?\d+(?:(?:px|rem|em|ch|ex|pt|r?lh|[dsl]?v(?:h|w|min|max)|cq[whib]|ms|deg)\b|%(?!\w))/g;
const designField =
	/^(?:(?:min|max)?(?:Width|Height|Size)|(?:label|title)?Font(?:Size|Weight)|lineHeight|(?:stroke|border|outline|tick|domain|grid)Width|cornerRadius\w*|borderRadius|padding\w*|margin\w*|(?:row|column)?gap|(?:grid|fill|stroke|dot)?opacity|label(?:Offset|Limit|Padding|Separation)|titlePadding|tick(?:Count|Size|Padding)|dx|dy|zIndex|skeletonRows|offsetDistance|aspectRatio|iconSize|flexBasis|zoom|(?:min|max)Zoom|thickness|angle|top|bottom|left|right|inset\w*|outlineOffset|transitionDuration|animationDuration)$/i;
const designConstant =
	/(?:^|_)(?:PX|BREAKPOINT|WIDTH|HEIGHT|SIZE|GAP|PADDING|INSET|RADIUS|ZOOM|OPACITY|FONT_SIZE|SKELETON_ROWS|COLLAPSE_THRESHOLD|HEAD_LINES|LIST_LIMIT|FIRST_PAGE|TICK_MS)$/;
const motion = /(?:transition|animation|duration|delay)/i;
const field = (node) =>
	node?.key?.name ??
	node?.key?.value ??
	node?.name?.name ??
	node?.id?.name ??
	(node?.type === "AssignmentExpression"
		? node.left.property?.name
		: undefined) ??
	(node?.type === "AssignmentPattern" ? node.left.name : undefined);
const transparent = new Set([
	"UnaryExpression",
	"JSXExpressionContainer",
	"TSAsExpression",
	"TSSatisfiesExpression",
	"LogicalExpression",
	"ConditionalExpression",
]);
const fullSize = new Set(["0%", "100%"]);
export function checkSource(path, source) {
	const errors = [];
	function report(pos, value) {
		const line = source.slice(0, pos).split("\n").length;
		errors.push(`${path}:${line}  ${value}`);
	}
	function units(value, start) {
		for (const match of value.matchAll(length))
			if (!fullSize.has(match[0])) report(start + match.index, match[0]);
	}
	if (path.endsWith(".css")) {
		const css = source.replace(/\/\*[\s\S]*?\*\//g, (s) =>
			s.replace(/[^\n]/g, " "),
		);
		units(css, 0);
		for (const m of css.matchAll(
			/(?:opacity|z-index|aspect-ratio|font-weight|line-height|transition|animation)\s*:\s*([^;}]+)/gi,
		)) {
			if (
				/(?:^|\s)(?:\d*\.)?\d+(?:s|\b)/.test(m[1]) &&
				!/^[01]$/.test(m[1].trim())
			)
				report(m.index, m[0]);
		}
		return errors;
	}
	const file = parse(source, {
		sourceType: "module",
		plugins: ["typescript", ...(/x$/.test(path) ? ["jsx"] : [])],
	});
	function walk(node, parents = []) {
		const owner = parents.findLast((n) => !transparent.has(n.type));
		const key = field(owner) ?? "";
		const parent = parents.at(-1);
		if (node.type === "NumericLiteral") {
			if (
				parent?.type === "CallExpression" &&
				parent.arguments[1] === node &&
				node.value > 1 &&
				["setTimeout", "setInterval"].includes(
					parent.callee.property?.name ?? parent.callee.name,
				)
			)
				report(node.start, `timer = ${node.value}`);
			if (parent?.type === "TemplateLiteral") {
				const index = parent.expressions.indexOf(node);
				const unit = parent.quasis[index + 1]?.value.raw.match(
					/^(px|rem|em|vh|vw|ms|%)/,
				)?.[0];
				if (unit) report(node.start, `${node.value}${unit}`);
			}
			if (
				parent?.type === "BinaryExpression" &&
				["<", "<=", ">", ">="].includes(parent.operator)
			) {
				const compared = parent.left === node ? parent.right : parent.left;
				if (
					node.value > 1 &&
					/(?:width|height)$/i.test(
						compared.property?.name ?? compared.name ?? "",
					)
				)
					report(node.start, `breakpoint = ${node.value}`);
			}
		}
		const string =
			node.type === "StringLiteral" || node.type === "TemplateElement";
		const value = node.type === "TemplateElement" ? node.value.raw : node.value;
		if (string) {
			units(value, node.start);
			if (motion.test(key) && /(?:^|\s)\d*\.?\d+s\b/.test(value))
				report(node.start, value);
		}
		if (
			node.type === "NumericLiteral" ||
			(string && /^-?\d*\.?\d+$/.test(value))
		) {
			// Zero resets a property, one is the identity for opacity and flex.
			const unitless =
				Number(value) === 0 ||
				(Number(value) === 1 &&
					/^(?:opacity|zIndex|tickCount|zoom|skeletonRows|lineHeight)$/.test(
						key,
					));
			const fileSize =
				key === "size" &&
				owner.type === "ObjectProperty" &&
				/\/mocks\/db\//.test(path);
			if (
				!unitless &&
				!fileSize &&
				(designField.test(key) ||
					designConstant.test(key) ||
					/(?:Width|Height|Padding|Breakpoint|FontSize|Radius|Inset|RowGap|ColumnGap)$/.test(
						key,
					))
			)
				report(node.start, `${key} = ${value}`);
		}
		const chain = [...parents, node];
		for (const entry of Object.values(node)) {
			if (Array.isArray(entry)) {
				for (const child of entry) if (child?.type) walk(child, chain);
			} else if (entry?.type) walk(entry, chain);
		}
	}
	walk(file);
	return errors;
}
if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	let scanned = 0;
	const findings = [];
	for (const root of roots) {
		for (const file of readdirSync(root, { recursive: true })) {
			const path = join(root, file).replaceAll("\\", "/");
			if (
				!/\.(?:[jt]sx?|css)$/.test(file) ||
				sources.has(path) ||
				/(?:\.(?:test|spec)\.|__fixtures__|__tests__|api\/(?:sharing-)?generated\/)/.test(
					path,
				)
			)
				continue;
			findings.push(...checkSource(path, readFileSync(path, "utf8")));
			scanned++;
		}
	}
	if (findings.length) {
		console.error(findings.join("\n"));
		console.error(
			"Use Fluent tokens or the shared ui-tokens.ts and chart-tokens.ts scales.",
		);
		process.exitCode = 1;
	}
	console.log(`UI tokens • ${scanned} files • ${findings.length} findings`);
}
