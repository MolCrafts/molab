import { lazy } from "react";

/**
 * `React.lazy` that shares one module promise between first render and
 * intent prefetch (hover / focus / idle). Calling `prefetch()` starts the
 * dynamic import so a later click does not wait on the network.
 */
type LazyModule = Awaited<ReturnType<Parameters<typeof lazy>[0]>>;
export const lazyWithPrefetch = <T extends LazyModule["default"]>(
  factory: () => Promise<{ default: T }>,
) => {
  let pending: Promise<{ default: T }> | undefined;
  const load = (): Promise<{ default: T }> => {
    pending ??= factory().catch((error: unknown) => {
      pending = undefined;
      throw error;
    });
    return pending;
  };
  return Object.assign(lazy(load), { prefetch: load });
};

export const prefetchLazy = (component: unknown): void => {
  if (
    component !== null &&
    typeof component === "object" &&
    "prefetch" in component &&
    typeof (component as { prefetch: unknown }).prefetch === "function"
  ) {
    // A warm-up miss must not surface as an uncaught error while the page is
    // still opening. The view's own load reports it if the user opens that view.
    void Promise.resolve((component as { prefetch: () => unknown }).prefetch()).catch(
      () => undefined,
    );
  }
};

export const prefetchOnIdle = (run: () => void): void => {
  if (typeof window === "undefined") return;
  const idle = window.requestIdleCallback;
  if (typeof idle === "function") {
    idle(() => run(), { timeout: 2500 });
    return;
  }
  window.setTimeout(run, 1);
};
