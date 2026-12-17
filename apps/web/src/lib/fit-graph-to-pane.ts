import type { FreeLayoutPluginContext } from "@flowgram.ai/free-layout-editor";

/** Fit the laid-out graph to its pane, including subsequent split and viewport resizes. */
export function fitGraphToPane(ctx: FreeLayoutPluginContext): Promise<void> {
  const fit = () => ctx.tools.fitView(false);
  ctx.playground.toDispose.push(ctx.playground.onResize(fit));
  return fit();
}
