import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { measureIncomplete } from "./contrast";

/**
 * C8.1: WCAG 2.1 AA violations on the page, one line each.
 *
 * Fluent's focus manager places hidden, empty sentinel elements
 * (`data-tabster-dummy`) and skips them itself. They are not content, so
 * findings on them are dropped, in the page and inside shadow roots.
 *
 * A surface that is still fading in is measured at partial opacity, so the
 * scan waits for finite animations to end.
 */
export async function accessibilityViolations(page: Page): Promise<string[]> {
  await page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    for (let waited = 0; waited < 120; waited++) {
      await frame();
      // A document does not list the animations inside its shadow roots.
      const roots: (Document | ShadowRoot)[] = [document];
      for (const root of roots)
        for (const element of root.querySelectorAll("*"))
          if (element.shadowRoot) roots.push(element.shadowRoot);
      const running = roots
        .flatMap((root) => root.getAnimations())
        .filter(
          (animation) =>
            animation.playState === "running" &&
            Number.isFinite(animation.effect?.getComputedTiming().endTime as number),
        );
      // An overlay starts its animation a frame after it mounts.
      if (running.length === 0 && waited >= 2) return;
      await Promise.all(running.map((animation) => animation.finished.catch(() => undefined)));
    }
  });
  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const unresolved = scan.incomplete.filter((rule) => rule.id === "color-contrast");
  const measured = await measureIncomplete(
    page,
    unresolved.flatMap((rule) => rule.nodes.map((node) => node.target)),
  );
  const findings = scan.violations.flatMap((violation) =>
    violation.nodes
      .filter(
        (node) =>
          !/^<[^ >]+[^>]*\sdata-tabster-dummy(?:=|[ >])/.test(node.html.split(">")[0] + ">"),
      )
      .map((node) => ({ id: violation.id, node })),
  );
  const kept = [];
  for (const finding of findings) {
    if (
      finding.id === "label-content-name-mismatch" &&
      (await ownLabelMatches(page, finding.node.target))
    )
      continue;
    kept.push(`${finding.id}: ${finding.node.html}`);
  }
  return kept.concat(measured);
}

/**
 * axe-core 4.14.1 counts an expanded tree item's nested items as its visible
 * label (dequelabs/axe-core#5505, fixed by #5509 after that release). A
 * finding stays unless the element's name holds its own visible text — its
 * text without nested tree items, groups and controls, as the fix reads it.
 * Remove once a release with the fix is installed.
 */
async function ownLabelMatches(page: Page, target: unknown): Promise<boolean> {
  const selector =
    Array.isArray(target) && target.every((part) => typeof part === "string") ? target : null;
  if (!selector || selector.length !== 1) return false;
  return page.evaluate((css) => {
    const element = document.querySelector(css);
    if (element?.getAttribute("role") !== "treeitem") return false;
    const name = (element.getAttribute("aria-label") ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    const own: string[] = [];
    const walk = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) own.push(node.textContent ?? "");
      if (!(node instanceof Element)) return;
      if (
        node !== element &&
        node.matches(
          '[role="treeitem"], [role="group"], button, [role="button"], [aria-hidden="true"]',
        )
      )
        return;
      if (node !== element && getComputedStyle(node).display === "none") return;
      node.childNodes.forEach(walk);
    };
    walk(element);
    const visible = own.join(" ").replace(/\s+/g, " ").trim().toLowerCase();
    return visible.length > 0 && name.includes(visible);
  }, selector[0]);
}
