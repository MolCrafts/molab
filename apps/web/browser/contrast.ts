import type { Page } from "@playwright/test";

/** WCAG relative luminance, with channels in sRGB byte order. */
function luminance(rgb: readonly number[]) {
  return rgb.reduce((sum, channel, i) => {
    const v = channel / 255;
    return (
      sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    );
  }, 0);
}

/** C8.1. Only a pixel whose paint changes with this text's ink belongs to a visible glyph.
 * Sample its backdrop with the ink transparent. Black and white both matter: the original
 * ink can be identical to its background, which is itself a contrast failure. */
export async function measureIncomplete(page: Page, targets: (string | string[])[][]) {
  const failures: string[] = [];
  for (const path of targets) {
    const runs = await page.evaluateHandle((selectors) => {
      let root: Document | ShadowRoot = document;
      let target: Element | null = null;
      for (const selector of selectors.flat()) {
        target = root.querySelector(selector);
        if (!target) throw new Error(`Missing axe target: ${selectors.join(" / ")}`);
        if (target.shadowRoot) root = target.shadowRoot;
      }
      if (!target) throw new Error("Missing axe selector");
      const runs = [];
      const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        const owner = text.parentNode;
        const label = text.textContent?.trim();
        if (!label || !(owner instanceof HTMLElement || owner instanceof SVGElement)) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        let { left, right, top, bottom } = range.getBoundingClientRect();
        const style = getComputedStyle(owner);
        const svg = owner instanceof SVGElement;
        const rgba = (svg ? style.fill : style.webkitTextFillColor).match(/[\d.]+/g)?.map(Number);
        if (!rgba || rgba.length < 3) throw new Error(`Unknown text ink: ${label}`);
        let opacity = (rgba[3] ?? 1) * (svg ? Number(style.fillOpacity) : 1);
        for (let ancestor: Element | null = owner; ancestor; ) {
          const css = getComputedStyle(ancestor);
          opacity *= Number(css.opacity);
          const box = ancestor.getBoundingClientRect();
          if (css.overflowX !== "visible") {
            left = Math.max(left, box.left);
            right = Math.min(right, box.right);
          }
          if (css.overflowY !== "visible") {
            top = Math.max(top, box.top);
            bottom = Math.min(bottom, box.bottom);
          }
          const tree = ancestor.getRootNode();
          ancestor = ancestor.parentElement ?? (tree instanceof ShadowRoot ? tree.host : null);
        }
        if (left >= right || top >= bottom) continue;
        const x = Math.max(0, Math.floor(scrollX + left));
        const y = Math.max(0, Math.floor(scrollY + top));
        const width = Math.ceil(scrollX + right) - x;
        const height = Math.ceil(scrollY + bottom) - y;
        if (width <= 0 || height <= 0) continue;
        const limit =
          parseFloat(style.fontSize) >= (Number(style.fontWeight) >= 700 ? 18.667 : 24) ? 3 : 4.5;
        const property = svg ? "fill" : "-webkit-text-fill-color";
        const original = owner.getAttribute("style");
        runs.push({
          sample: { clip: { x, y, width, height }, ink: rgba.slice(0, 3), opacity, limit, label },
          paint: (color: string) => owner.style.setProperty(property, color, "important"),
          restore: () => {
            if (original === null) owner.removeAttribute("style");
            else owner.setAttribute("style", original);
          },
        });
      }
      return runs;
    }, path);
    try {
      const samples = await runs.evaluate((items) => items.map((run) => run.sample));
      for (const [index, { clip, ink, opacity, limit, label }] of samples.entries()) {
        const paints: string[] = [];
        try {
          for (const color of ["transparent", "black", "white"]) {
            await runs.evaluate((items, paint) => items[paint.index].paint(paint.color), {
              index,
              color,
            });
            const image = await page.screenshot({ clip, fullPage: true, scale: "css" });
            paints.push(image.toString("base64"));
          }
        } finally {
          await runs.evaluate((items, i) => items[i].restore(), index);
        }
        const backgrounds = await page.evaluate(async (images) => {
          const [background, black, white] = await Promise.all(
            images.map(async (encoded) => {
              const img = new Image();
              img.src = `data:image/png;base64,${encoded}`;
              await img.decode();
              const canvas = document.createElement("canvas");
              canvas.width = img.width;
              canvas.height = img.height;
              const ctx = canvas.getContext("2d");
              if (!ctx) throw new Error("Cannot read contrast samples");
              ctx.drawImage(img, 0, 0);
              return ctx.getImageData(0, 0, img.width, img.height).data;
            }),
          );
          const colors = new Set<number>();
          for (let i = 0; i < background.length; i += 4) {
            if (
              black[i] !== white[i] ||
              black[i + 1] !== white[i + 1] ||
              black[i + 2] !== white[i + 2]
            )
              colors.add((background[i] << 16) | (background[i + 1] << 8) | background[i + 2]);
          }
          return [...colors].map((c) => [c >>> 16, (c >>> 8) & 255, c & 255]);
        }, paints);
        if (!backgrounds.length) throw new Error(`No exposed glyphs to measure for “${label}”`);
        let minimum = Infinity;
        for (const bg of backgrounds) {
          const fore = luminance(ink.map((v, i) => v * opacity + bg[i] * (1 - opacity)));
          const back = luminance(bg);
          minimum = Math.min(
            minimum,
            (Math.max(fore, back) + 0.05) / (Math.min(fore, back) + 0.05),
          );
        }
        if (minimum < limit)
          failures.push(
            `color-contrast: ${label} measures ${minimum.toFixed(2)}:1 (requires ${limit}:1)`,
          );
      }
    } finally {
      await runs.dispose();
    }
  }
  return failures;
}
