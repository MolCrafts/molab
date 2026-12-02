import { ErrorBar } from "@molcrafts/ui/react-error";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/** Keeps a molvis-core / WebGL throw from taking down the whole app. */
export class MolvisErrorBoundary extends Component<Props, State> {
  public state: State = { error: null };

  public static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("molvis viewer failed:", error, info);
  }

  public componentDidUpdate(prev: Props): void {
    if (prev.children !== this.props.children && this.state.error) {
      this.setState({ error: null });
    }
  }

  public render(): ReactNode {
    if (this.state.error) {
      return (
        <ErrorBar sentence="Could not display the structure." detail={this.state.error.message} />
      );
    }
    return this.props.children;
  }
}
