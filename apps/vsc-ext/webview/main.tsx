import { ui } from "@/lib/ui-tokens";
import {
  Button,
  FluentProvider,
  makeStyles,
  Spinner,
  Tooltip,
  teamsHighContrastTheme,
  tokens,
} from "@fluentui/react-components";
import { DocumentRegular } from "@fluentui/react-icons";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { ProductMark } from "@/app/shell/ProductMark";
import { WorkflowPreview } from "@/components/workflow";
import { useDocumentTheme } from "@/lib/document-theme";
import { dark, light } from "../../web/src/lib/brand";
import "@/styles/document.css";
import "./index.css";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
const vscode = acquireVsCodeApi();
const openSource = () => vscode.postMessage({ type: "openSource" });

function readTheme() {
  const classes = document.body.classList;
  if (classes.contains("vscode-high-contrast") || classes.contains("vscode-high-contrast-light")) {
    return teamsHighContrastTheme;
  }
  return classes.contains("vscode-dark") ? dark : light;
}

function subscribeTheme(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

const useStyles = makeStyles({
  header: { display: "flex", alignItems: "center", justifyContent: "space-between" },
  preview: {
    boxSizing: "border-box",
    height: ui.viewport.height,
    display: "flex",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
    padding: tokens.spacingHorizontalM,
  },
});

function App() {
  const styles = useStyles();
  const theme = useSyncExternalStore(subscribeTheme, readTheme);
  useDocumentTheme(theme);
  const [source, setSource] = useState<string | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent): void => {
      const message = event.data;
      if (message?.type === "update" && typeof message.text === "string") setSource(message.text);
    };
    window.addEventListener("message", onMessage);
    vscode.postMessage({ type: "ready" });
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <FluentProvider theme={theme}>
      <main className={styles.preview} aria-label="Workflow preview">
        <header className={styles.header}>
          <ProductMark />
          <Tooltip content="Open source" relationship="label">
            <Button
              appearance="subtle"
              icon={<DocumentRegular />}
              aria-label="Open source"
              onClick={openSource}
            />
          </Tooltip>
        </header>
        {source === null ? (
          <Spinner label="Loading workflow" />
        ) : (
          <WorkflowPreview source={source} onOpenSource={openSource} />
        )}
      </main>
    </FluentProvider>
  );
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
