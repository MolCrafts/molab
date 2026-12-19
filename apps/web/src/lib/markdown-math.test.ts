/**
 * Math normalization contract (see markdown-math.ts).
 */

import { describe, expect, it } from "@rstest/core";

import {
  normalizeDisplayMath,
  normalizeLatexDelimiters,
  prepareMarkdownMath,
} from "./markdown-math";

describe("normalizeLatexDelimiters", () => {
  it("rewrites \\(…\\) to $…$ and \\[…\\] to a fenced display block", () => {
    const src = "exponent \\(\\nu\\) in \\(R_g \\sim N^{\\nu}\\).\n\n\\[R_g \\sim N^{\\nu}\\]";
    expect(normalizeLatexDelimiters(src)).toBe(
      "exponent $\\nu$ in $R_g \\sim N^{\\nu}$.\n\n$$\nR_g \\sim N^{\\nu}\n$$",
    );
  });

  it("never rewrites inside fenced code", () => {
    const src = "```tex\n\\(x\\)\n```\n\n\\(y\\)";
    expect(normalizeLatexDelimiters(src)).toBe("```tex\n\\(x\\)\n```\n\n$y$");
  });
});

describe("normalizeDisplayMath", () => {
  it("rewrites a whole-line $$…$$ into a fenced display block, keeping its indentation", () => {
    const src = "The pair potential is\n\n$$V(r) = 4\\varepsilon(\\sigma/r)^{12}$$\n\ntail";
    expect(normalizeDisplayMath(src)).toBe(
      "The pair potential is\n\n$$\nV(r) = 4\\varepsilon(\\sigma/r)^{12}\n$$\n\ntail",
    );
    expect(normalizeDisplayMath("  $$x$$")).toBe("  $$\n  x\n  $$");
  });

  it("leaves mid-line, single-dollar, two-formula, empty and already-fenced math as written", () => {
    for (const src of [
      "depth $$E_{min} = -\\varepsilon$$ at the well",
      "minimum at $r_{min} = 2^{1/6}\\sigma$",
      // Two formulas on one line would merge into one bogus block.
      "$$a$$ and $$b$$",
      "$$$$",
      "$$ $$",
      "$$\nE = mc^2\n$$",
    ]) {
      expect(normalizeDisplayMath(src)).toBe(src);
    }
  });

  it("never rewrites inside backtick or tilde fenced code blocks", () => {
    const src = '```python\nprice = "$$100$$"\n```\n\n$$E = mc^2$$';
    expect(normalizeDisplayMath(src)).toBe('```python\nprice = "$$100$$"\n```\n\n$$\nE = mc^2\n$$');
    expect(normalizeDisplayMath("~~~\n$$raw$$\n~~~")).toBe("~~~\n$$raw$$\n~~~");
  });
});

describe("prepareMarkdownMath", () => {
  it("chains latex delimiters then display fence normalization", () => {
    const src = "\\(\\nu\\) in\n\n\\[R_g \\sim N^{\\nu}\\]";
    expect(prepareMarkdownMath(src)).toBe("$\\nu$ in\n\n$$\nR_g \\sim N^{\\nu}\n$$");
  });
});
