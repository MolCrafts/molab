import { ErrorBar } from "@molcrafts/ui/react-error";
import type { ReactNode } from "react";
import { isRouteErrorResponse, useRouteError } from "react-router-dom";
import { ProductMark } from "@/app/shell/ProductMark";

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
      <ErrorBar
        sentence={missing ? "Page not found." : "Could not open this page."}
        detail={detail}
      />
    </main>
  );
}
