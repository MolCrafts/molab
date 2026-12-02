import { makeStyles, tokens } from "@fluentui/react-components";
/**
 * Code-split a centre renderer behind its own chunk.
 *
 * The renderer registry wants a plain `ComponentType<RendererProps>`, but the
 * heavy viewers (the flowgram canvas, Monaco) should not be in
 * the entry bundle — most sessions never open them. This wraps `React.lazy` so
 * a registration keeps its eager-looking shape while the module is fetched on
 * first render, with the workbench's standard loading surface in between.
 */

import { type ComponentType, createElement, type JSX, lazy, Suspense } from "react";
import type { RendererProps } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    padding: tokens.spacingHorizontalXXL,
  },
});

function LazyFrame({
  Lazy,
  title,
  ...props
}: RendererProps & { Lazy: ComponentType<RendererProps>; title: string }): JSX.Element {
  const layoutStyles = useLayoutStyles();

  return (
    <Suspense
      fallback={
        <div className={layoutStyles.row}>
          <WorkbenchOperationState kind="loading" title={title} />
        </div>
      }
    >
      <Lazy {...props} />
    </Suspense>
  );
}

/**
 * Wrap a dynamic import as a registry-ready renderer.
 *
 * @param load Resolves the renderer component (a named export, not a default).
 * @param title Optional label for the loading state while the chunk arrives.
 * @returns A component that suspends on first render, then renders the module.
 */
export const lazyRenderer = (
  load: () => Promise<ComponentType<RendererProps>>,
  title = "Loading…",
): ComponentType<RendererProps> => {
  const Lazy = lazy(async () => ({ default: await load() }));
  const render: ComponentType<RendererProps> = (props) =>
    createElement(LazyFrame, { ...props, Lazy, title });
  render.displayName = "LazyRenderer";
  return render;
};
