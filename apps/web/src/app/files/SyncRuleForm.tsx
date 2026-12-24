import { ErrorBar } from "@molcrafts/ui/react-error";
import { ui } from "@/lib/ui-tokens";
/** Non-modal sync form anchored to a file-tree row. */

import {
  Button,
  Checkbox,
  Input,
  makeStyles,
  mergeClasses,
  Portal,
  Radio,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { ArrowRightRegular, ClockRegular, DismissRegular, EyeRegular } from "@fluentui/react-icons";
import { useQueryClient } from "@tanstack/react-query";
import { type JSX, useEffect, useLayoutEffect, useRef, useState } from "react";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { useConfirm } from "@/components/ConfirmDialog";

import { reportStatus } from "@/lib/status-report";
import {
  deleteSyncRule,
  previewSyncRule,
  runSyncRule,
  type SyncContent,
  type SyncFileType,
  type SyncRule,
  type SyncWhen,
  saveSyncRule,
  syncRuleKeys,
} from "./syncRules";

const useLayoutStyles = makeStyles({
  row: {
    display: "inline-flex",
    color: tokens.colorNeutralForeground2,
  },
  icon: workbenchLayout.compactIcon,
  label: {
    display: "flex",
    alignItems: "flex-start",
    gap: tokens.spacingHorizontalS,
  },
  input: {
    marginTop: tokens.spacingVerticalXS,
  },
  detail: {
    display: "block",
  },
  caption: {
    display: "block",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  form: {
    position: "fixed",
    zIndex: ui.layer.popover,
    width: ui.measure.tile,
    maxHeight: `min(${ui.measure.content}, calc(${ui.viewport.height} - ${ui.glyph.regular}))`,
    overflow: "auto",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    padding: tokens.spacingHorizontalM,
    color: tokens.colorNeutralForeground1,
    boxShadow: tokens.shadow16,
  },
  syncRuleFormForm: {
    visibility: "visible",
  },
  syncRuleFormForm2: {
    visibility: "hidden",
  },
  syncRuleFormRow: {
    marginBottom: tokens.spacingVerticalM,
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: tokens.spacingHorizontalS,
  },
  content: {
    minWidth: "0",
  },
  syncRuleFormCaption: workbenchLayout.metadata,
  h2: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  fieldset: {
    minWidth: "0",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalM,
    },
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("0"),
    padding: "0",
  },
  identifier: {
    wordBreak: "break-all",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  syncRuleFormFieldset: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalS,
    },
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("0"),
    padding: "0",
  },
  legend: {
    marginBottom: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  syncRuleFormContent: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXS,
    },
    paddingLeft: tokens.spacingHorizontalL,
  },
  syncRuleFormLabel: workbenchLayout.inlineDetails,
  syncRuleFormRow2: {
    marginTop: tokens.spacingVerticalXS,
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  minutesBetweenSyncs: {
    height: ui.row.small,
    width: ui.column.short,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    paddingInline: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  syncRuleFormRow3: {
    display: "flex",
    gap: tokens.spacingHorizontalS,
  },
  pre: {
    maxHeight: ui.column.readout,
    overflow: "auto",
    whiteSpace: "pre-wrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
});

const FILE_TYPES: { id: SyncFileType; label: string }[] = [
  { id: "py", label: "Python" },
  { id: "json", label: "JSON" },
  { id: "md", label: "Markdown" },
  { id: "images", label: "Images" },
  { id: "logs", label: "Logs" },
];

const statusLabel = (status: string | null): string => {
  if (status === "ok") return "Succeeded";
  if (status === "error") return "Failed";
  if (status === "skipped") return "Skipped";
  return status ?? "";
};

const timeLabel = (value: string | null): string => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
};

export const syncMarkLabel = (when: SyncWhen, intervalMinutes: number): string => {
  if (when === "on-open") return "Syncs when this workspace opens";
  if (when === "interval") return `Syncs every ${intervalMinutes} minutes`;
  return "Syncs when you ask";
};

export const SyncMark = ({
  when,
  intervalMinutes,
}: {
  when: SyncWhen;
  intervalMinutes: number;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const label = syncMarkLabel(when, intervalMinutes);
  const Icon = when === "manual" ? ArrowRightRegular : ClockRegular;
  return (
    <span role="img" title={label} aria-label={label} className={layoutStyles.row}>
      <Icon className={layoutStyles.icon} aria-hidden />
    </span>
  );
};

interface Draft {
  direction: "pull" | "push";
  content: SyncContent;
  types: SyncFileType[];
  extraFiles: "keep" | "remove";
  when: SyncWhen;
  minutes: number;
}

interface SyncRuleFormProps {
  nodeId: string;
  name: string;
  relativePath: string;
  kind: "file" | "directory";
  rule: SyncRule | null;
  rulesLoading: boolean;
  onClose: () => void;
  onSynced: () => void;
}

export const SyncRuleForm = ({
  nodeId,
  name,
  relativePath,
  kind,
  rule,
  rulesLoading,
  onClose,
  onSynced,
}: SyncRuleFormProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const queryClient = useQueryClient();
  const panelRef = useRef<HTMLFormElement>(null);
  const dirty = useRef(false);
  // While the remove confirm is open, a click in it is not a click outside the panel.
  const confirming = useRef(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [placed, setPlaced] = useState(false);
  const [direction, setDirection] = useState<Draft["direction"]>(rule?.direction ?? "pull");
  const [content, setContent] = useState<SyncContent>(rule?.content ?? "everything");
  const [types, setTypes] = useState<SyncFileType[]>(rule?.types ?? []);
  const [extraFiles, setExtraFiles] = useState<Draft["extraFiles"]>(rule?.extraFiles ?? "keep");
  const [when, setWhen] = useState<SyncWhen>(rule?.when ?? "manual");
  const [minutes, setMinutes] = useState(rule?.intervalMinutes ?? 15);
  const [ruleId, setRuleId] = useState<string | null>(rule?.id ?? null);
  const [last, setLast] = useState<Pick<SyncRule, "lastRunAt" | "lastStatus" | "lastOutput">>({
    lastRunAt: rule?.lastRunAt ?? null,
    lastStatus: rule?.lastStatus ?? null,
    lastOutput: rule?.lastOutput ?? null,
  });
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const [running, setRunning] = useState(false);
  const folder = kind === "directory";

  const draft = (): Draft => ({ direction, content, types, extraFiles, when, minutes });

  useEffect(() => {
    if (!rule || dirty.current) return;
    setDirection(rule.direction);
    setContent(rule.content);
    setTypes(rule.types);
    setExtraFiles(rule.extraFiles);
    setWhen(rule.when);
    setMinutes(rule.intervalMinutes);
    setRuleId(rule.id);
    setLast(rule);
  }, [rule]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const place = (): void => {
      const row = document.querySelector(`[data-tree-id="${CSS.escape(nodeId)}"]`);
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const bounds = row?.getBoundingClientRect();
      const inset = ui.overlayInset;
      let left = bounds ? bounds.right + inset : Math.max(inset, window.innerWidth - width - inset);
      let top = bounds ? bounds.top : inset;
      if (left + width > window.innerWidth - inset) {
        left = Math.max(inset, (bounds?.left ?? window.innerWidth) - width - inset);
      }
      if (top + height > window.innerHeight - inset) {
        top = Math.max(inset, window.innerHeight - height - inset);
      }
      panel.style.top = `${top}px`;
      panel.style.left = `${left}px`;
      setPlaced(true);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(panel);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [nodeId]);

  useEffect(() => {
    panelRef.current?.focus();
  }, []);

  useEffect(() => {
    const onPointer = (event: PointerEvent): void => {
      if (confirming.current) return;
      if (!panelRef.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", onPointer);
    return () => window.removeEventListener("pointerdown", onPointer);
  }, [onClose]);

  const fail = (message: string): null => {
    setError(message);
    return null;
  };

  const commit = async (next: Draft): Promise<SyncRule | null> => {
    dirty.current = true;
    setDirection(next.direction);
    setContent(next.content);
    setTypes(next.types);
    setExtraFiles(next.extraFiles);
    setWhen(next.when);
    setMinutes(next.minutes);
    if (folder && next.content === "types" && next.types.length === 0) {
      return fail("Select at least one file type.");
    }
    if (next.when === "interval" && next.minutes < 5) {
      return fail("Interval must be at least 5 minutes.");
    }
    setError("");
    try {
      const saved = await saveSyncRule({
        path: relativePath,
        kind,
        direction: next.direction,
        content: folder ? next.content : "everything",
        types: folder && next.content === "types" ? next.types : [],
        extraFiles: folder ? next.extraFiles : "keep",
        when: next.when,
        intervalMinutes: next.minutes >= 5 ? next.minutes : 15,
      });
      setRuleId(saved.id);
      setLast(saved);
      await queryClient.invalidateQueries({ queryKey: syncRuleKeys.all });
      return saved;
    } catch (caught) {
      return fail(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const syncNow = async (): Promise<void> => {
    if (running) return;
    const saved = await commit(draft());
    if (!saved) return;
    setRunning(true);
    reportStatus(`Syncing ${name}…`, "info", 0);
    try {
      const result = await runSyncRule(saved.id);
      setLast(result.rule);
      setPreview(result.output);
      reportStatus(`Synced ${name}`, "success");
      await queryClient.invalidateQueries({ queryKey: syncRuleKeys.all });
      onSynced();
    } catch (caught) {
      fail(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setRunning(false);
    }
  };

  const previewNow = async (): Promise<void> => {
    if (running) return;
    const saved = await commit(draft());
    if (!saved) return;
    setRunning(true);
    reportStatus(`Previewing ${name}…`, "info", 0);
    try {
      const result = await previewSyncRule(saved.id);
      setPreview(result.output);
      reportStatus(`Preview of ${name} is ready`, "success");
    } catch (caught) {
      fail(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setRunning(false);
    }
  };

  const remove = async (): Promise<void> => {
    if (!ruleId || running) return;
    confirming.current = true;
    const confirmed = await confirm({
      title: `Remove the sync rule for “${name}”?`,
      description: "Syncing this path stops. Files already synced stay where they are.",
      confirmLabel: "Remove rule",
      destructive: true,
    });
    // Released a frame later: the click that closed the confirm is still being
    // dispatched and must not read as a click outside this panel.
    requestAnimationFrame(() => {
      confirming.current = false;
    });
    if (!confirmed) return;
    setRunning(true);
    try {
      await deleteSyncRule(ruleId);
      await queryClient.invalidateQueries({ queryKey: syncRuleKeys.all });
      onClose();
    } catch (caught) {
      fail(caught instanceof Error ? caught.message : String(caught));
      setRunning(false);
    }
  };

  const noun = folder ? "folder" : "file";

  function syncOptions<T extends "direction" | "content" | "extraFiles" | "when">(
    field: T,
    options: readonly [Draft[T], string, string?][],
  ) {
    const current = draft();
    return options.map(([value, label, hint]) => (
      <Radio
        key={value}
        name={field}
        value={value}
        checked={current[field] === value}
        onChange={() => void commit({ ...draft(), [field]: value })}
        label={
          hint
            ? {
                children: (
                  <span>
                    <span className={layoutStyles.detail}>{label}</span>
                    <span className={layoutStyles.caption}>{hint}</span>
                  </span>
                ),
              }
            : label
        }
      />
    ));
  }

  // The confirm renders beside the portal, not inside the form, so its submit
  // and Escape never reach the form's own handlers.
  const panel = (
    <Portal>
      <form
        ref={panelRef}
        tabIndex={-1}
        aria-label={`Sync ${name}`}
        className={mergeClasses(
          layoutStyles.form,
          placed ? layoutStyles.syncRuleFormForm : layoutStyles.syncRuleFormForm2,
        )}
        onSubmit={(event) => {
          event.preventDefault();
          void syncNow();
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
        onContextMenu={(event) => event.stopPropagation()}
      >
        <div className={layoutStyles.syncRuleFormRow}>
          <div className={layoutStyles.content}>
            <p className={layoutStyles.syncRuleFormCaption}>Sync</p>
            <h2 className={layoutStyles.h2} title={name}>
              {name}
            </h2>
          </div>
          <Tooltip content="Close sync" relationship="label">
            <Button
              onClick={onClose}
              appearance="subtle"
              size="small"
              aria-label="Close sync"
              icon={<DismissRegular />}
            />
          </Tooltip>
        </div>
        <fieldset disabled={rulesLoading || running} className={layoutStyles.fieldset}>
          <p className={layoutStyles.identifier}>{relativePath || "(workspace root)"}</p>
          <fieldset className={layoutStyles.syncRuleFormFieldset}>
            <legend className={layoutStyles.legend}>Direction</legend>
            {syncOptions("direction", [
              [
                "pull",
                "Bring here",
                `Copies this ${noun} into the local mirror. Later opens read that copy.`,
              ],
              ["push", "Send there", "Writes the local mirror back. This changes the remote copy."],
            ])}
          </fieldset>
          {folder ? (
            <fieldset className={layoutStyles.syncRuleFormFieldset}>
              <legend className={layoutStyles.legend}>What to copy</legend>
              {syncOptions("content", [
                ["everything", "Everything"],
                ["records", "Records and notes", "JSON, Markdown, text, and YAML."],
                ["code", "Code", "Python and workflow files."],
                [
                  "skip-bulk",
                  "Skip bulk products",
                  "Skips out/, checkpoints/, and large trajectory files.",
                ],
                ["types", "Selected types"],
              ])}
              {content === "types" ? (
                <div className={layoutStyles.syncRuleFormContent}>
                  {FILE_TYPES.map((type) => (
                    <div key={type.id} className={layoutStyles.syncRuleFormLabel}>
                      <Checkbox
                        label={type.label}
                        checked={types.includes(type.id)}
                        onChange={() => {
                          const nextTypes = types.includes(type.id)
                            ? types.filter((item) => item !== type.id)
                            : [...types, type.id];
                          void commit({ ...draft(), content: "types", types: nextTypes });
                        }}
                      />
                    </div>
                  ))}
                </div>
              ) : null}
            </fieldset>
          ) : null}
          {folder ? (
            <fieldset className={layoutStyles.syncRuleFormFieldset}>
              <legend className={layoutStyles.legend}>Files only on one side</legend>
              {syncOptions("extraFiles", [
                ["keep", "Keep"],
                ["remove", "Remove files the source does not have"],
              ])}
            </fieldset>
          ) : null}
          <fieldset className={layoutStyles.syncRuleFormFieldset}>
            <legend className={layoutStyles.legend}>When</legend>
            {syncOptions("when", [
              ["manual", "Manual", "Only when you choose Sync now."],
              ["on-open", "When this workspace opens", "Once, after this serve connects."],
            ])}
            <div className={layoutStyles.label}>
              <Radio
                className={layoutStyles.input}
                name="when"
                value="interval"
                checked={when === "interval"}
                aria-labelledby="sync-when-interval"
                onChange={() => void commit({ ...draft(), when: "interval" })}
              />
              <div>
                <span id="sync-when-interval" className={layoutStyles.detail}>
                  Every
                </span>
                <span className={layoutStyles.syncRuleFormRow2}>
                  <Input
                    appearance="underline"
                    type="number"
                    min={5}
                    step={1}
                    aria-label="Minutes between syncs"
                    className={layoutStyles.minutesBetweenSyncs}
                    value={String(minutes)}
                    onChange={(event) => {
                      const parsed = Number(event.target.value);
                      if (Number.isFinite(parsed)) setMinutes(parsed);
                    }}
                    onBlur={(event) => {
                      const parsed = Number(event.target.value);
                      const nextMinutes = Number.isFinite(parsed) ? parsed : minutes;
                      if (when === "interval") void commit({ ...draft(), minutes: nextMinutes });
                    }}
                  />
                  <span>minutes</span>
                </span>
                <span className={layoutStyles.caption}>
                  While this serve is running. At least 5 minutes.
                </span>
              </div>
            </div>
          </fieldset>
          {last.lastRunAt ? (
            <p className={layoutStyles.syncRuleFormCaption}>
              Last sync {timeLabel(last.lastRunAt)} · {statusLabel(last.lastStatus)}
              {last.lastOutput ? ` · ${last.lastOutput}` : ""}
            </p>
          ) : null}
          {error ? <ErrorBar sentence="Could not apply the sync rule." detail={error} /> : null}
          <div className={layoutStyles.syncRuleFormRow3}>
            <Tooltip content="Preview" relationship="label">
              <Button
                icon={<EyeRegular />}
                type="button"
                onClick={() => void previewNow()}
                appearance="secondary"
                size="small"
              />
            </Tooltip>
            <Button type="submit" appearance="primary" size="small">
              Sync now
            </Button>
          </div>
          {preview ? <pre className={layoutStyles.pre}>{preview}</pre> : null}
          {ruleId ? (
            <Button type="button" onClick={() => void remove()} appearance="subtle" size="small">
              Remove rule
            </Button>
          ) : null}
        </fieldset>
      </form>
    </Portal>
  );

  return (
    <>
      {panel}
      {confirmDialog}
    </>
  );
};
