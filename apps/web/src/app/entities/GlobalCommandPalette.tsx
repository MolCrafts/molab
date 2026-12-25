import {
  Button,
  Listbox,
  makeStyles,
  Option,
  OptionGroup,
  Popover,
  PopoverSurface,
  SearchBox,
  tokens,
} from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { buildCatalog, type CatalogEntry, searchCatalog } from "@/app/entities/catalog";
import { type EntityRef, entityMeta } from "@/app/entities/kinds";
import { entityPath } from "@/app/entities/paths";
import { usePreview } from "@/app/preview/PreviewContext";
import type { PreviewTarget } from "@/app/preview/target";
import { shortcut } from "@/app/shell/keys";
import { ShortcutHint } from "@/app/shell/ShortcutHint";
import type { WorkspaceSnapshot } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

import { listCommands, useWorkbenchGeneration } from "@/plugins/contributions/workbench";
import { hostLabel } from "@/plugins/knowledge/hostLabel";
import { useKnowledgeListQuery } from "@/plugins/knowledge/queries";

const useLayoutStyles = makeStyles({
  hint: {
    marginInlineStart: "auto",
    paddingInlineStart: tokens.spacingHorizontalL,
    fontFamily: tokens.fontFamilyBase,
    color: tokens.colorNeutralForeground2,
  },
  location: {
    marginInlineStart: "auto",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    overflow: "hidden",
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase200,
  },
  surface: { width: `min(${ui.measure.wide}, ${ui.viewport.dialog})`, boxSizing: "border-box" },
  opened: {
    width: `min(${ui.measure.wide}, ${ui.viewport.dialog})`,
    justifySelf: "center",
    zIndex: 1,
  },
  search: { minWidth: 0, maxWidth: "100%", width: "100%" },
  results: {
    overflowY: "auto",
    maxHeight: `min(${ui.viewport.half}, ${ui.measure.panel})`,
    marginTop: tokens.spacingVerticalS,
  },
  icon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
    flex: "none",
    color: tokens.colorNeutralForeground2,
  },
  mark: {
    backgroundColor: "transparent",
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorBrandForegroundLink,
  },
});

export interface PaletteCommand {
  id: string;
  label: string;
  detail?: string;
  /** Registry spelling ("alt+b"); shown using the platform’s modifier names. */
  keybinding?: string;
  run: () => void;
}

interface GlobalCommandPaletteProps {
  snapshot: WorkspaceSnapshot;
  /** Host actions for ⌘⇧P (Reload, Reconnect, …). */
  commands?: PaletteCommand[];
}

export type PaletteMode = "goto" | "commands";

const paletteRequests = new Set<(mode: PaletteMode) => void>();

/** Open the palette from chrome (the title-bar command centre, the mobile search). */
export const openCommandPalette = (mode: PaletteMode = "goto"): void => {
  for (const request of paletteRequests) request(mode);
};

function scoreCommand(query: string, label: string, detail?: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const hay = `${label} ${detail ?? ""}`.toLowerCase();
  if (hay === q) return 100;
  if (hay.startsWith(q)) return 80;
  if (hay.includes(q)) return 50;
  let i = 0;
  for (const ch of hay) {
    if (ch === q[i]) i += 1;
    if (i >= q.length) return 20;
  }
  return 0;
}

// ── Go to rows (L13-5) ─────────────────────────────────────────────────────────

const GROUP_ORDER: readonly { kind: string; heading: string }[] = [
  { kind: "run", heading: "Runs" },
  { kind: "experiment", heading: "Experiments" },
  { kind: "project", heading: "Projects" },
  { kind: "knowledge", heading: "Documents" },
  { kind: "asset", heading: "Assets" },
  { kind: "workflow", heading: "Workflows" },
];

const entryValue = (entry: CatalogEntry): string => `${entry.ref.kind}:${entry.ref.id}`;

/** Results grouped by kind, each group keeping the search's own order. */
const groupResults = (entries: readonly CatalogEntry[]): [string, CatalogEntry[]][] =>
  GROUP_ORDER.flatMap(({ kind, heading }) => {
    const members = entries.filter((entry) => entry.ref.kind === kind);
    return members.length > 0 ? [[heading, members] as [string, CatalogEntry[]]] : [];
  });

/** Where the entry lives, read as a path: project › experiment. */
const whereOf = (ref: EntityRef, snapshot: WorkspaceSnapshot): string => {
  if (ref.kind === "run") {
    const run = snapshot.runs.find((item) => item.id === ref.id);
    const project = snapshot.projects.find((item) => item.id === run?.projectId);
    const experiment = snapshot.experiments.find((item) => item.id === run?.experimentId);
    return [project?.name, experiment?.name, run?.id].filter(Boolean).join(" › ");
  }
  if (ref.kind === "experiment") {
    const experiment = snapshot.experiments.find((item) => item.id === ref.id);
    return snapshot.projects.find((item) => item.id === experiment?.projectId)?.name ?? "";
  }
  if (ref.kind === "knowledge") {
    const at = ref.id.lastIndexOf("/knowledges/");
    return hostLabel(snapshot, at < 0 ? "" : ref.id.slice(0, at));
  }
  return "";
};

/** What ⇧↵ previews; null where the kind has no Preview (workflow). */
const previewTargetOf = (ref: EntityRef, snapshot: WorkspaceSnapshot): PreviewTarget | null => {
  switch (ref.kind) {
    case "run": {
      const run = snapshot.runs.find((item) => item.id === ref.id);
      return run
        ? { kind: "run", runId: run.id, projectId: run.projectId, experimentId: run.experimentId }
        : null;
    }
    case "experiment": {
      const experiment = snapshot.experiments.find((item) => item.id === ref.id);
      return experiment
        ? { kind: "experiment", projectId: experiment.projectId, experimentId: experiment.id }
        : null;
    }
    case "project":
      return { kind: "project", projectId: ref.id };
    case "asset":
      return { kind: "asset", assetId: ref.id };
    case "knowledge":
      return { kind: "knowledge", path: ref.id };
    default:
      return null;
  }
};

const EntryGlyph = ({ entry }: { entry: CatalogEntry }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  if (entry.ref.kind === "run" && entry.ref.status) {
    return <StatusIcon status={entry.ref.status} />;
  }
  const Icon = entityMeta(entry.ref.kind).icon;
  return <Icon className={layoutStyles.icon} />;
};

/** The first match of the query, marked in the link colour. */
const Marked = ({ text, query }: { text: string; query: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const needle = query.trim().toLowerCase();
  const at = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className={layoutStyles.mark}>{text.slice(at, at + needle.length)}</mark>
      {text.slice(at + needle.length)}
    </>
  );
};

export const GlobalCommandPalette = ({
  snapshot,
  commands = [],
}: GlobalCommandPaletteProps): JSX.Element => {
  useWorkbenchGeneration();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PaletteMode>("goto");
  const [query, setQuery] = useState("");
  const styles = useLayoutStyles();
  const listId = useId();
  const field = useRef<HTMLInputElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);
  const [active, setActive] = useState<string>();
  const preview = usePreview();

  const modeRef = useRef(mode);
  const openRef = useRef(open);
  modeRef.current = mode;
  openRef.current = open;

  useEffect(() => {
    const request = (next: PaletteMode): void => {
      setQuery("");
      setActive(undefined);
      setMode(next);
      setOpen(true);
    };
    paletteRequests.add(request);
    return () => {
      paletteRequests.delete(request);
    };
  }, []);

  // ⌘K → go to; ⌘⇧P → commands (molvis / VS Code parity).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const key = event.key.toLowerCase();
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;
      if (key === "k" && !event.shiftKey) {
        event.preventDefault();
        if (openRef.current && modeRef.current === "goto") {
          setOpen(false);
        } else {
          setQuery("");
          setActive(undefined);
          setMode("goto");
          setOpen(true);
        }
      } else if (key === "p" && event.shiftKey) {
        event.preventDefault();
        if (openRef.current && modeRef.current === "commands") {
          setOpen(false);
        } else {
          setQuery("");
          setActive(undefined);
          setMode("commands");
          setOpen(true);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const knowledgeQuery = useKnowledgeListQuery({}, open && mode === "goto");
  const knowledgeDocs = knowledgeQuery.data?.notes ?? [];
  const knowledgeLoading = knowledgeQuery.isFetching;
  const knowledgeError = knowledgeQuery.error
    ? knowledgeQuery.error instanceof Error
      ? knowledgeQuery.error.message
      : "Failed to load knowledge search entries."
    : null;

  const catalog = useMemo(() => buildCatalog(snapshot, knowledgeDocs), [snapshot, knowledgeDocs]);

  // ">" in Go to switches to Commands, as in VS Code (L13-6).
  const commandMode = mode === "commands" || query.startsWith(">");
  const commandQuery = mode === "commands" ? query : query.replace(/^>\s*/, "");
  const gotoResults = useMemo(
    () => (commandMode ? [] : searchCatalog(catalog, query)),
    [catalog, query, commandMode],
  );

  const allCommands: PaletteCommand[] = [
    ...listCommands()
      .filter((command) => command.isVisible?.() ?? true)
      .map((command) => ({
        id: command.id,
        label: command.title,
        detail: command.category,
        keybinding: command.keybinding,
        run: () => {
          void command.run();
        },
      })),
    ...commands,
  ];
  const commandResults = allCommands
    .map((c) => ({ cmd: c, score: scoreCommand(commandQuery, c.label, c.detail) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.cmd.label.localeCompare(b.cmd.label))
    .map((x) => x.cmd);

  const close = (): void => setOpen(false);
  const openEntry = (entry: CatalogEntry, asPreview: boolean): void => {
    const target = asPreview ? previewTargetOf(entry.ref, snapshot) : null;
    if (target) {
      preview.preview(target);
      close();
      return;
    }
    const path = entityPath(entry.ref, snapshot);
    if (!path) return;
    preview.close();
    navigate(path);
    close();
  };
  const runCommandEntry = (cmd: PaletteCommand): void => {
    close();
    cmd.run();
  };

  const groups = groupResults(gotoResults);
  const values = commandMode
    ? commandResults.map((cmd) => cmd.id)
    : groups.flatMap(([, entries]) => entries.map(entryValue));
  const noResults = values.length === 0;
  const choose = (value: string, previewOnly: boolean) => {
    if (commandMode) {
      const command = commandResults.find((cmd) => cmd.id === value);
      if (command) runCommandEntry(command);
    } else {
      const entry = gotoResults.find((item) => entryValue(item) === value);
      if (entry) openEntry(entry, previewOnly);
    }
  };
  const optionId = (value: string) => `${listId}-${encodeURIComponent(value)}`;
  return (
    <div ref={anchor} className={open ? styles.opened : undefined}>
      <SearchBox
        ref={field}
        className={styles.search}
        appearance="underline"
        aria-label={commandMode && open ? "Commands" : "Go to"}
        aria-keyshortcuts="Meta+K Control+K"
        // Closed, the field says what it does and its key (frames: "Go to…  Ctrl K").
        placeholder={
          open
            ? commandMode
              ? "Commands"
              : "Go to"
            : `Go to…  ${shortcut("mod+k").replace("+", " ")}`
        }
        onClick={() => {
          if (!open) openCommandPalette("goto");
        }}
        role="combobox"
        aria-expanded={open}
        aria-controls={open && !noResults ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={active && values.includes(active) ? optionId(active) : undefined}
        value={open ? query : ""}
        onChange={(_, data) => {
          if (!open) {
            setMode("goto");
            setOpen(true);
          }
          setQuery(data.value);
          setActive(undefined);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" || event.key === "Tab") {
            close();
            return;
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) openCommandPalette("goto");
            const index = active ? values.indexOf(active) : -1;
            const next =
              event.key === "ArrowDown"
                ? Math.min(index + 1, values.length - 1)
                : index < 0
                  ? values.length - 1
                  : Math.max(0, index - 1);
            const value = values[next];
            if (value) {
              setActive(value);
              document.getElementById(optionId(value))?.scrollIntoView({ block: "nearest" });
            }
          } else if (event.key === "Enter") {
            event.preventDefault();
            const value = active && values.includes(active) ? active : values[0];
            if (value) choose(value, event.shiftKey);
          }
        }}
      />
      <Popover
        open={open}
        onOpenChange={(_, data) => setOpen(data.open)}
        positioning={{ target: anchor.current, position: "below", align: "center" }}
        withArrow={false}
        unstable_disableAutoFocus
      >
        <PopoverSurface
          role="region"
          aria-label={commandMode ? "Commands" : "Go to"}
          className={styles.surface}
        >
          {!noResults && (
            <Listbox
              id={listId}
              className={styles.results}
              aria-label="Results"
              tabIndex={-1}
              selectedOptions={active ? [active] : []}
              onOptionSelect={(_, data) => {
                if (data.optionValue) choose(data.optionValue, false);
              }}
            >
              {commandMode
                ? commandResults.map((cmd) => (
                    <Option id={optionId(cmd.id)} key={cmd.id} value={cmd.id} text={cmd.label}>
                      {cmd.detail && `${cmd.detail}: `}
                      {cmd.label}{" "}
                      {cmd.keybinding && (
                        <span className={styles.hint}>
                          <ShortcutHint shortcut={shortcut(cmd.keybinding)} />
                        </span>
                      )}
                    </Option>
                  ))
                : groups.map(([heading, entries]) => (
                    <OptionGroup key={heading} label={heading}>
                      {entries.map((entry) => (
                        <Option
                          id={optionId(entryValue(entry))}
                          key={entryValue(entry)}
                          value={entryValue(entry)}
                          text={entry.ref.label ?? entry.ref.id}
                        >
                          <EntryGlyph entry={entry} />
                          <span>
                            <Marked text={entry.ref.label ?? entry.ref.id} query={query} />
                          </span>
                          <span className={styles.location}>{whereOf(entry.ref, snapshot)}</span>
                        </Option>
                      ))}
                    </OptionGroup>
                  ))}
            </Listbox>
          )}
          {!commandMode && knowledgeError && (
            <ErrorBar sentence="Documents unavailable." detail={knowledgeError} />
          )}
          {noResults && (
            <WorkbenchOperationState
              kind={!commandMode && knowledgeLoading ? "loading" : "empty"}
              title={
                knowledgeLoading && !commandMode ? "Searching…" : `No results match “${query}”.`
              }
              action={<Button onClick={() => setQuery("")}>Clear filter</Button>}
            />
          )}
        </PopoverSurface>
      </Popover>
    </div>
  );
};
