import {
  Button,
  Caption1,
  Checkbox,
  makeStyles,
  Spinner,
  Subtitle2,
  ToggleButton,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { ArrowClockwiseRegular, DismissRegular, PanelRightRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { createContext, isValidElement, type ReactNode, useContext, useState } from "react";
import { WorkbenchOperationState } from "@/components/workbench/WorkbenchOperationState";
import { ui } from "@/lib/ui-tokens";

/** The owning run editor sets the layout for all contributed output views. */
export const CompactRun = createContext(false);

export interface RunViewFileItem {
  id: string;
  label: ReactNode;
  meta?: string;
  icon?: ReactNode;
  color?: string;
  checked?: boolean;
  selected?: boolean;
}

export type RunViewStateSpec =
  | { kind: "loading" }
  | { kind: "empty"; title: string; detail?: string; action?: ReactNode }
  | { kind: "error"; sentence: string; detail: string; onRetry?: () => void };

const useStyles = makeStyles({
  view: {
    position: "relative",
    display: "flex",
    height: "100%",
    minHeight: 0,
    backgroundColor: tokens.colorNeutralBackground1,
    '&[data-compact="true"]': { flexDirection: "column" },
  },
  center: { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0, flex: 1 },
  header: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalS,
    padding: tokens.spacingHorizontalS,
  },
  body: { minHeight: 0, overflow: "auto", flex: 1, padding: tokens.spacingHorizontalM },
  files: {
    width: `min(${ui.ratio.fifth}, ${ui.measure.medium})`,
    overflow: "auto",
    padding: tokens.spacingHorizontalS,
    '[data-compact="true"] > &': { width: "auto", maxHeight: ui.column.readout },
  },
  list: {
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    listStyleType: "none",
    padding: 0,
    margin: 0,
    gap: tokens.spacingVerticalXS,
  },
  stylePanel: {
    padding: tokens.spacingHorizontalM,
    overflow: "auto",
    width: `min(${ui.ratio.quarter},${ui.measure.field})`,
    backgroundColor: tokens.colorNeutralBackground2,
    '[data-compact="true"] > &': {
      position: "absolute",
      insetInline: 0,
      bottom: 0,
      zIndex: ui.layer.raised,
      maxHeight: ui.ratio.detail,
      width: "auto",
      boxShadow: tokens.shadow16,
    },
  },
  styleTitle: { display: "flex", alignItems: "center", justifyContent: "space-between" },
});

export function RunOutputFiles({
  items,
  mode,
  onSelect,
}: {
  items: readonly RunViewFileItem[];
  mode: "check" | "pick";
  onSelect: (id: string) => void;
}) {
  const styles = useStyles();
  return (
    <nav aria-label="Files" className={styles.files}>
      <Subtitle2>Files</Subtitle2>
      <ul className={styles.list}>
        {!items.length && <li>No files.</li>}
        {items.map((item) => (
          <li key={item.id}>
            {mode === "check" ? (
              <Checkbox
                checked={Boolean(item.checked)}
                indicator={
                  item.checked && item.color
                    ? { style: { backgroundColor: item.color, borderColor: item.color } }
                    : undefined
                }
                label={{
                  children: (
                    <>
                      {item.icon}
                      {item.label}
                    </>
                  ),
                }}
                onChange={() => onSelect(item.id)}
              />
            ) : (
              <ToggleButton
                appearance="subtle"
                checked={!!item.selected}
                icon={isValidElement(item.icon) ? item.icon : undefined}
                onClick={() => onSelect(item.id)}
              >
                {item.label}
              </ToggleButton>
            )}{" "}
            {item.meta && <Caption1>{item.meta}</Caption1>}
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function RunOutputView({
  files,
  header,
  actions,
  style,
  state,
  children,
}: {
  files: ReactNode;
  header?: ReactNode;
  actions?: ReactNode;
  style?: ReactNode;
  state?: RunViewStateSpec | null;
  children?: ReactNode;
}) {
  const styles = useStyles();
  const compact = useContext(CompactRun);
  const [styleOpen, setStyleOpen] = useState<{ compact: boolean; open: boolean }>();
  const open = styleOpen?.compact === compact ? styleOpen.open : !compact;
  const setOpen = (open: boolean) => setStyleOpen({ compact, open });
  const reload = state?.kind === "error" ? state.onRetry : undefined;
  return (
    <div className={styles.view} data-compact={compact}>
      {files}
      <div className={styles.center}>
        {(header || actions || reload || (style && !open)) && (
          <header className={styles.header}>
            {header}
            {actions}
            {reload && (
              <Tooltip content="Reload output" relationship="label">
                <Button
                  aria-label="Reload output"
                  appearance="subtle"
                  icon={<ArrowClockwiseRegular />}
                  onClick={reload}
                />
              </Tooltip>
            )}
            {style && !open && (
              <Tooltip content="Show style" relationship="label">
                <Button
                  appearance="subtle"
                  aria-label="Show style"
                  icon={<PanelRightRegular />}
                  onClick={() => setOpen(true)}
                />
              </Tooltip>
            )}
          </header>
        )}
        <div className={styles.body}>
          {state?.kind === "loading" ? (
            <div role="status" aria-busy="true">
              <Spinner label="Loading output" />
            </div>
          ) : state?.kind === "error" ? (
            <ErrorBar sentence={state.sentence} detail={state.detail} />
          ) : state ? (
            <WorkbenchOperationState
              kind={state.kind}
              title={state.title}
              detail={state.detail}
              action={state.action}
            />
          ) : (
            children
          )}
        </div>
      </div>
      {style && open && (
        <aside className={styles.stylePanel} aria-label="Style">
          <div className={styles.styleTitle}>
            <Subtitle2>Style</Subtitle2>
            <Tooltip content="Hide style" relationship="label">
              <Button
                appearance="subtle"
                aria-label="Hide style"
                icon={<DismissRegular />}
                onClick={() => setOpen(false)}
              />
            </Tooltip>
          </div>
          {style}
        </aside>
      )}
    </div>
  );
}
