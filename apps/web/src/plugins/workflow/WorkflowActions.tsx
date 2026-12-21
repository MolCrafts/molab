/**
 * The Workflow view's actions, as VS Code editor-title actions in the tab row
 * (retrofit R7 / R8: there is no toolbar row): icons only — read only (a lock,
 * for a code workflow), Save (only while edited; ⌘S is the way), Graph |
 * Source (List | Graph on a phone), then undo · redo and zoom − % + · fit while
 * the graph is shown. They sit before the experiment's own actions.
 */
import { Button, makeStyles, ToggleButton, Tooltip, tokens } from "@fluentui/react-components";
import {
  AddRegular,
  ArrowRedoRegular,
  ArrowUndoRegular,
  CodeRegular,
  FlowRegular,
  FullScreenMaximizeRegular,
  LockClosedRegular,
  SaveRegular,
  SubtractRegular,
  TextNumberListLtrRegular,
} from "@fluentui/react-icons";
import { WorkspaceDocumentActions } from "@molcrafts/ui/workspace";
import type { JSX } from "react";
import { ui } from "@/lib/ui-tokens";

import type { CanvasTools } from "./flowgram-canvas";

const useLayoutStyles = makeStyles({
  detail: {
    marginInline: tokens.spacingHorizontalXS,
    height: ui.glyph.regular,
    width: ui.marker.hairline,
    backgroundColor: tokens.colorNeutralStroke2,
  },
  workflow: {
    order: "-9999",
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
  },
  readOnlyDefinedInCode: {
    display: "flex",
    width: ui.row.dense,
    height: ui.row.dense,
    alignItems: "center",
    justifyContent: "center",
    color: tokens.colorNeutralForeground2,
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  button: {
    color: tokens.colorBrandForeground1,
  },
  choiceicon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
  },
  identifier: {
    minWidth: ui.prose.number,
    textAlign: "center",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
});

export type WorkflowMode = "list" | "graph" | "source";

const MODES = [
  { value: "graph", label: "Graph", icon: FlowRegular },
  { value: "source", label: "Source", icon: CodeRegular },
] as const;
/** Phones read the tasks as a list first (L06-8). */
const PHONE_MODES = [
  { value: "list", label: "Task list", icon: TextNumberListLtrRegular },
  { value: "graph", label: "Graph", icon: FlowRegular },
] as const;

const Rule = (): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <span aria-hidden className={layoutStyles.detail} />;
};

export interface WorkflowActionsProps {
  readOnly: boolean;
  phone: boolean;
  mode: WorkflowMode;
  onModeChange: (mode: WorkflowMode) => void;
  /** Live canvas tools while the graph is shown; null otherwise. */
  tools: CanvasTools | null;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
}

export const WorkflowActions = ({
  readOnly,
  phone,
  mode,
  onModeChange,
  tools,
  dirty,
  saving,
  onSave,
}: WorkflowActionsProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <WorkspaceDocumentActions>
      {/* `order-first`: the view's actions come before the experiment's (Resume, ⋯). */}
      <div role="toolbar" aria-label="Workflow" className={layoutStyles.workflow}>
        {readOnly ? (
          <span
            role="img"
            aria-label="Read only — defined in code"
            title="Read only — defined in code"
            className={layoutStyles.readOnlyDefinedInCode}
          >
            <LockClosedRegular aria-hidden className={layoutStyles.icon} />
          </span>
        ) : null}
        {dirty ? (
          <Tooltip content={saving ? "Saving…" : "Save"} relationship="label">
            <Button
              disabled={saving}
              className={layoutStyles.button}
              onClick={onSave}
              appearance="subtle"
              size="small"
              aria-label={saving ? "Saving…" : "Save"}
              icon={<SaveRegular aria-hidden />}
              aria-keyshortcuts="⌘S"
            />
          </Tooltip>
        ) : null}
        {(phone ? PHONE_MODES : MODES).map((choice) => (
          <Tooltip key={choice.value} content={choice.label} relationship="label">
            <ToggleButton
              onClick={() => onModeChange(choice.value)}
              appearance="subtle"
              size="small"
              checked={mode === choice.value}
              aria-label={choice.label}
              icon={<choice.icon aria-hidden className={layoutStyles.choiceicon} />}
            />
          </Tooltip>
        ))}
        {tools && !phone ? (
          <>
            <Rule />
            {tools.editable ? (
              <>
                <Tooltip content="Undo" relationship="label">
                  <Button
                    onClick={tools.undo}
                    appearance="subtle"
                    size="small"
                    aria-label="Undo"
                    icon={<ArrowUndoRegular aria-hidden />}
                    aria-keyshortcuts="⌘Z"
                  />
                </Tooltip>
                <Tooltip content="Redo" relationship="label">
                  <Button
                    onClick={tools.redo}
                    appearance="subtle"
                    size="small"
                    aria-label="Redo"
                    icon={<ArrowRedoRegular aria-hidden />}
                    aria-keyshortcuts="⇧⌘Z"
                  />
                </Tooltip>
                <Rule />
              </>
            ) : null}
            <Tooltip content="Zoom out" relationship="label">
              <Button
                onClick={tools.zoomOut}
                appearance="subtle"
                size="small"
                aria-label="Zoom out"
                icon={<SubtractRegular aria-hidden />}
              />
            </Tooltip>
            <span aria-live="polite" className={layoutStyles.identifier}>
              {tools.zoomPercent}%
            </span>
            <Tooltip content="Zoom in" relationship="label">
              <Button
                onClick={tools.zoomIn}
                appearance="subtle"
                size="small"
                aria-label="Zoom in"
                icon={<AddRegular aria-hidden />}
              />
            </Tooltip>
            <Tooltip content="Fit to view" relationship="label">
              <Button
                onClick={tools.fit}
                appearance="subtle"
                size="small"
                aria-label="Fit to view"
                icon={<FullScreenMaximizeRegular aria-hidden />}
              />
            </Tooltip>
            <Rule />
          </>
        ) : (
          <Rule />
        )}
      </div>
    </WorkspaceDocumentActions>
  );
};
