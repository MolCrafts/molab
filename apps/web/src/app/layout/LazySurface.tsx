import { Spinner } from "@fluentui/react-components";
import { type ReactNode, Suspense } from "react";
import { FailureMessage } from "@/components/FailureMessage";
import { SurfaceErrorBoundary } from "./SurfaceErrorBoundary";

interface LazySurfaceProps {
  resetKey: string;
  loadingTitle?: string;
  errorTitle?: string;
  className?: string;
  children: ReactNode;
  /** Let the enclosing workbench retain its current view during a tab transition. */
  suspense?: boolean;
}

/** Local failure/loading isolation for route chunks and lazy plugin surfaces. */
export const LazySurface = ({
  resetKey,
  loadingTitle = "Loading view…",
  errorTitle = "Could not load this view",
  className,
  children,
  suspense = true,
}: LazySurfaceProps): JSX.Element => (
  <SurfaceErrorBoundary
    resetKey={resetKey}
    fallback={(error) => (
      <div className={className}>
        <FailureMessage title={errorTitle}>{error.message}</FailureMessage>
      </div>
    )}
  >
    {suspense ? (
      <Suspense fallback={<Spinner label={loadingTitle} />}>{children}</Suspense>
    ) : (
      children
    )}
  </SurfaceErrorBoundary>
);
