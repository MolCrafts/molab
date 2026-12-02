import { Component, type ErrorInfo, type ReactNode } from "react";
import { ProductMark } from "@/app/shell/ProductMark";
import { FailureMessage } from "@/components/FailureMessage";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    error: null,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error("Unhandled error:", error, errorInfo);
  }

  public render(): ReactNode {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <>
        <header>
          <ProductMark />
        </header>
        <FailureMessage title="Could not display the workspace.">
          {this.state.error.message}
        </FailureMessage>
      </>
    );
  }
}
