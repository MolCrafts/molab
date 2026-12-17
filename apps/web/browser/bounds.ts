import { expect, type Locator } from "@playwright/test";

export async function bounds(locator: Locator) {
  await expect(locator).toBeVisible();
  return locator.evaluate((element) => element.getBoundingClientRect().toJSON() as DOMRect);
}
