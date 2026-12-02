/**
 * Preview states (Figma L12-10). While the state is unknown the header shows
 * the kind's icon, never a status glyph: a loading run has no verdict yet.
 */
import { Button, makeStyles, ProgressBar, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import { entityMeta } from "@/app/entities/kinds";
import type { SemanticObjectType } from "@/app/types";
import { FailureMessage } from "@/components/FailureMessage";

import { KindIcon, PreviewFrame } from "./PreviewFrame";

const useLayoutStyles = makeStyles({
  content: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalS,
    },
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  button: {
    fontWeight: tokens.fontWeightRegular,
  },
});

interface StateProps {
  title: string;
  mono?: boolean;
  kindLabel: string;
  onOpen: () => void;
  onClose: () => void;
}

const KIND_OF: Record<string, SemanticObjectType> = {
  run: "run",
  attempt: "run",
  task: "task",
  experiment: "experiment",
  project: "project",
  asset: "asset",
  file: "workspace-file",
  document: "knowledge",
};

const lead = (kindLabel: string): JSX.Element => (
  <KindIcon icon={entityMeta(KIND_OF[kindLabel] ?? "run").icon} />
);

export const PreviewLoading = ({ kindLabel, ...frame }: StateProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <PreviewFrame {...frame} lead={lead(kindLabel)} context={kindLabel}>
      <div role="status" aria-label={`Loading ${frame.title}`} className={layoutStyles.content}>
        <ProgressBar aria-label="Loading preview" />
        <p className={layoutStyles.caption}>Loading {frame.title} …</p>
      </div>
    </PreviewFrame>
  );
};

export const PreviewGone = ({ kindLabel, ...frame }: StateProps): JSX.Element => {
  return (
    <PreviewFrame {...frame} lead={lead(kindLabel)} context={kindLabel}>
      <FailureMessage
        title={`This ${kindLabel} no longer exists`}
        explanation="It was removed after the list was read. The list refreshes on its own."
      />
    </PreviewFrame>
  );
};

export const PreviewError = ({
  kindLabel,
  message,
  onRetry,
  ...frame
}: StateProps & { message: string; onRetry: () => void }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <PreviewFrame
      {...frame}
      lead={lead(kindLabel)}
      context={kindLabel}
      actions={
        <Button
          className={layoutStyles.button}
          onClick={onRetry}
          appearance="secondary"
          size="small"
        >
          Retry
        </Button>
      }
    >
      <FailureMessage title={`Could not load this ${kindLabel}`}>{message}</FailureMessage>
    </PreviewFrame>
  );
};
