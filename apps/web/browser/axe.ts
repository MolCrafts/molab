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
  return scan.violations
    .flatMap((violation) =>
      violation.nodes
        .filter(
          (node) =>
            !/^<[^ >]+[^>]*\sdata-tabster-dummy(?:=|[ >])/.test(node.html.split(">")[0] + ">"),
        )
        .map((node) => `${violation.id}: ${node.html}`),
    )
    .concat(measured);
}
