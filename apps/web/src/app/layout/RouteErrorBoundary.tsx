import type { ReactNode } from "react";
import { isRouteErrorResponse, useRouteError } from "react-router-dom";
import { ProductMark } from "@/app/shell/ProductMark";
import { FailureMessage } from "@/components/FailureMessage";

export function RouteErrorBoundary(): ReactNode {
  const error = useRouteError();
  const response = isRouteErrorResponse(error) ? error : null;
  const missing = response?.status === 404;
  const detail = response
    ? [
        response.status,
        response.statusText,
        typeof response.data === "string" ? response.data : JSON.stringify(response.data),
      ]
        .filter(Boolean)
        .join(" ")
    : error instanceof Error
      ? error.message
      : String(error);
  return (
    <main>
      <header>
        <a href="/" title="Open workspace">
          <ProductMark />
        </a>
      </header>
      <FailureMessage title={missing ? "Page not found." : "Could not open this page."}>
        {detail}
      </FailureMessage>
    </main>
  );
}
