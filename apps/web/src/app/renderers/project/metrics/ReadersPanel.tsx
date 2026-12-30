/**
 * The Readers side panel over project Metrics: every reader ingest uses here
 * (molab's own, the packages' and the project's), with its patterns, the files
 * it matches, what it feeds, and a dry run. A project reader is added from a
 * Python file under `work/readers/`; the same registration is one terminal
 * command (`molab project readers add`).
 */
import {
  Button,
  DrawerBody,
  DrawerHeader,
  DrawerHeaderTitle,
  Field,
  Input,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  OverlayDrawer,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { DismissRegular, MoreHorizontalRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type JSX, useState } from "react";
import { type MetricReaderRow, type MetricReaderTestResponse, projectsApi } from "@/api/projects";
import { WorkbenchOperationState } from "@/components/workbench";
import { ProblemIcon } from "@/components/workbench/StatusBadge";
import { formatInteger, formatRelative } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { CommandLine } from "./CommandLine";
import {
  addCommand,
  feedsText,
  filesText,
  nameFromFile,
  readerName,
  readerTag,
  shortPath,
  takenPatterns,
  testSummary,
  unreadableText,
} from "./readersModel";
import { projectMetricsKeys, useReaders, useReaderTests } from "./useProjectMetrics";

const useLayoutStyles = makeStyles({
  surface: { width: ui.measure.dialog, maxWidth: ui.viewport.width },
  intro: {
    margin: 0,
    paddingBlockEnd: tokens.spacingVerticalL,
    borderBlockEndWidth: tokens.strokeWidthThin,
    borderBlockEndStyle: "solid",
    borderBlockEndColor: tokens.colorNeutralStroke2,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  list: { listStyle: "none", margin: 0, padding: 0 },
  item: {
    display: "grid",
    gap: tokens.spacingVerticalXS,
    paddingBlock: tokens.spacingVerticalM,
    borderBlockEndWidth: tokens.strokeWidthThin,
    borderBlockEndStyle: "solid",
    borderBlockEndColor: tokens.colorNeutralStroke2,
  },
  line: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    minWidth: 0,
  },
  name: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  spacer: { flexGrow: 1 },
  count: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    fontVariantNumeric: "tabular-nums",
  },
  mono: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  muted: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  test: {
    display: "grid",
    gap: tokens.spacingVerticalS,
    marginBlockStart: tokens.spacingVerticalS,
    marginInlineStart: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  testHead: { display: "flex", gap: tokens.spacingHorizontalS, alignItems: "baseline" },
  strong: { fontWeight: tokens.fontWeightSemibold },
  problem: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr)",
    columnGap: tokens.spacingHorizontalS,
    alignItems: "start",
  },
  edit: { display: "flex", gap: tokens.spacingHorizontalS, alignItems: "end" },
  editInput: { flexGrow: 1 },
  section: {
    display: "grid",
    gap: tokens.spacingVerticalM,
    paddingBlockStart: tokens.spacingVerticalL,
  },
  heading: {
    margin: 0,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  pair: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)",
    gap: tokens.spacingHorizontalM,
  },
  actions: { display: "flex", gap: tokens.spacingHorizontalS },
  monoInput: { fontFamily: tokens.fontFamilyMonospace, width: "100%", minWidth: 0 },
  tag: {
    paddingInline: tokens.spacingHorizontalXS,
    ...shorthands.border(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke1),
    borderRadius: tokens.borderRadiusSmall,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  path: {
    fontFamily: tokens.fontFamilyMonospace,
    overflowWrap: "anywhere",
  },
});

interface Tested {
  result: MetricReaderTestResponse;
  at: string;
}

/** The dry run of a reader: files read, and an unreadable example with its reason. */
const TestResult = ({
  tested,
  onEditPattern,
}: {
  tested: Tested;
  onEditPattern?: () => void;
}): JSX.Element => {
  const styles = useLayoutStyles();
  const { result } = tested;
  return (
    <section className={styles.test} aria-label={`Test result for ${result.name}`}>
      <div className={styles.testHead}>
        <span className={styles.strong}>Test result</span>
        <span className={styles.muted}>{formatRelative(tested.at)}</span>
      </div>
      <span>{testSummary(result)}</span>
      {result.unreadable ? (
        <div className={styles.problem}>
          <ProblemIcon detail="Files the reader could not read." />
          <span>
            {formatInteger(result.unreadable)} {result.unreadable === 1 ? "file" : "files"} could
            not be read
            {result.unreadableExample ? `, for example (${result.unreadableExample.reason}):` : "."}
            {result.unreadableExample ? (
              <>
                <br />
                <span className={styles.path} title={result.unreadableExample.path}>
                  {shortPath(result.unreadableExample.path)}
                </span>
              </>
            ) : null}
          </span>
        </div>
      ) : null}
      {onEditPattern && result.unreadable ? (
        <div className={styles.actions}>
          <Button size="small" onClick={onEditPattern}>
            Edit pattern
          </Button>
        </div>
      ) : null}
    </section>
  );
};

export interface ReadersPanelProps {
  projectId: string;
  projectName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  writeDeniedReason: string | null;
}

export const ReadersPanel = ({
  projectId,
  projectName,
  open,
  onOpenChange,
  writeDeniedReason,
}: ReadersPanelProps): JSX.Element => {
  const styles = useLayoutStyles();
  const client = useQueryClient();
  const readers = useReaders(projectId);
  const rows = readers.data ?? [];
  const tests = useReaderTests(
    projectId,
    rows.filter((row) => (row.matched ?? 0) > 0).map((row) => row.name),
    open,
  );
  const [tested, setTested] = useState<Record<string, Tested>>({});
  const [editing, setEditing] = useState<{ name: string; pattern: string } | null>(null);
  const [file, setFile] = useState("");
  const [cls, setCls] = useState("");
  const [pattern, setPattern] = useState("");
  const [dryRun, setDryRun] = useState<Tested | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = () =>
    client.invalidateQueries({ queryKey: projectMetricsKeys.readers(projectId) });
  const fail = (err: unknown) => setError(err instanceof Error ? err.message : String(err));

  const runTest = useMutation({
    mutationFn: (name: string) => projectsApi.testReader(projectId, name),
    onSuccess: (result) =>
      setTested((current) => ({
        ...current,
        [result.name]: { result, at: new Date().toISOString() },
      })),
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (name: string) => projectsApi.removeReader(projectId, name),
    onSuccess: refresh,
    onError: fail,
  });
  // A pattern edit is the registration again with new patterns: remove, then add.
  const repattern = useMutation({
    mutationFn: async ({ row, patterns }: { row: MetricReaderRow; patterns: string[] }) => {
      await projectsApi.removeReader(projectId, row.name);
      await projectsApi.addReader(projectId, { name: row.name, source: row.source, patterns });
    },
    onSuccess: () => {
      setEditing(null);
      void refresh();
    },
    onError: fail,
  });

  const patterns = pattern
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const name = nameFromFile(file);
  const spec = { name, source: `${file}:${cls}`, patterns };
  const complete = Boolean(file && cls && name && patterns.length);
  const taken = takenPatterns(rows, patterns);
  const testSpec = useMutation({
    mutationFn: () => projectsApi.testReaderSpec(projectId, spec),
    onSuccess: (result) => setDryRun({ result, at: new Date().toISOString() }),
    onError: fail,
  });
  const add = useMutation({
    mutationFn: () => projectsApi.addReader(projectId, spec),
    onSuccess: () => {
      setFile("");
      setCls("");
      setPattern("");
      setDryRun(null);
      void refresh();
    },
    onError: fail,
  });

  return (
    <OverlayDrawer
      position="end"
      open={open}
      onOpenChange={(_, data) => onOpenChange(data.open)}
      className={styles.surface}
    >
      <DrawerHeader>
        <DrawerHeaderTitle
          action={
            <Tooltip content="Close" relationship="label">
              <Button
                appearance="subtle"
                icon={<DismissRegular />}
                onClick={() => onOpenChange(false)}
              />
            </Tooltip>
          }
        >
          Readers
        </DrawerHeaderTitle>
      </DrawerHeader>
      <DrawerBody>
        <p className={styles.intro}>
          A reader turns files that match a pattern into metric series for every Metrics tab.
          Built-in readers ship with molab, project readers live in work/readers/, and molpy readers
          come with molpy.
        </p>
        {error ? <ErrorBar sentence="The readers could not be changed." detail={error} /> : null}
        {readers.isPending ? (
          <WorkbenchOperationState
            kind="loading"
            title="Loading readers…"
            skeletonRows={ui.skeleton.short}
          />
        ) : readers.isError ? (
          <ErrorBar sentence="Could not list the readers." detail={String(readers.error)} />
        ) : (
          <ul className={styles.list} aria-label="Readers">
            {rows.map((row) => {
              const shown = readerName(row);
              const feeds = feedsText(row, tests.get(row.name) ?? tested[row.name]?.result);
              const unreadable = unreadableText(row.sniffFailed);
              const project = row.kind === "project";
              return (
                <li key={`${row.kind}:${row.name}`} className={styles.item}>
                  <div className={styles.line}>
                    <span className={styles.name}>{shown}</span>
                    <span className={styles.tag}>{readerTag(row)}</span>
                    <span className={styles.spacer} />
                    <span className={styles.count}>
                      {unreadable ? (
                        <ProblemIcon detail={`${unreadable}: the reader refused these files.`} />
                      ) : null}
                      {filesText(row.matched)}
                      {unreadable ? ` · ${unreadable}` : ""}
                    </span>
                    <Menu>
                      <MenuTrigger disableButtonEnhancement>
                        <Tooltip content={`Actions for ${shown}`} relationship="label">
                          <Button
                            appearance="subtle"
                            size="small"
                            icon={<MoreHorizontalRegular />}
                          />
                        </Tooltip>
                      </MenuTrigger>
                      <MenuPopover>
                        <MenuList>
                          <MenuItem onClick={() => runTest.mutate(row.name)}>
                            Test on matching files
                          </MenuItem>
                          {project ? (
                            <>
                              <MenuItem
                                disabled={Boolean(writeDeniedReason)}
                                onClick={() =>
                                  setEditing({
                                    name: row.name,
                                    pattern: (row.patterns ?? []).join(" "),
                                  })
                                }
                              >
                                Edit pattern
                              </MenuItem>
                              <MenuItem
                                disabled={Boolean(writeDeniedReason)}
                                onClick={() => remove.mutate(row.name)}
                              >
                                Remove reader
                              </MenuItem>
                            </>
                          ) : null}
                        </MenuList>
                      </MenuPopover>
                    </Menu>
                  </div>
                  <span className={styles.mono} title={(row.patterns ?? []).join(" ")}>
                    {(row.patterns ?? []).join(" ")}
                  </span>
                  {row.error ? (
                    <span className={styles.count}>
                      <ProblemIcon detail={row.error} />
                      {row.error}
                    </span>
                  ) : feeds ? (
                    <span className={styles.muted}>{feeds}</span>
                  ) : null}
                  {editing?.name === row.name ? (
                    <form
                      className={styles.edit}
                      onSubmit={(event) => {
                        event.preventDefault();
                        const next = editing.pattern.split(/[\s,]+/).filter(Boolean);
                        if (next.length) repattern.mutate({ row, patterns: next });
                      }}
                    >
                      <Field label="Files it reads" className={styles.editInput}>
                        <Input
                          appearance="underline"
                          className={styles.monoInput}
                          value={editing.pattern}
                          onChange={(_, data) => setEditing({ ...editing, pattern: data.value })}
                        />
                      </Field>
                      <Button type="submit" appearance="primary">
                        Save pattern
                      </Button>
                      <Button onClick={() => setEditing(null)}>Cancel</Button>
                    </form>
                  ) : null}
                  {tested[row.name] ? (
                    <TestResult
                      tested={tested[row.name] as Tested}
                      onEditPattern={
                        project && !writeDeniedReason
                          ? () =>
                              setEditing({
                                name: row.name,
                                pattern: (row.patterns ?? []).join(" "),
                              })
                          : undefined
                      }
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        <section className={styles.section} aria-label="Add a reader">
          <h3 className={styles.heading}>Add a reader</h3>
          <div className={styles.pair}>
            <Field label="Python file">
              <Input
                appearance="underline"
                className={styles.monoInput}
                placeholder="work/readers/my_reader.py"
                value={file}
                onChange={(_, data) => setFile(data.value)}
              />
            </Field>
            <Field label="Class">
              <Input
                appearance="underline"
                className={styles.monoInput}
                placeholder="MyReader"
                value={cls}
                onChange={(_, data) => setCls(data.value)}
              />
            </Field>
          </div>
          <Field
            label="Files it reads"
            validationState={taken.length ? "warning" : "none"}
            validationMessage={
              taken.length
                ? taken
                    .map((item) => `${item.pattern} is already read by ${item.reader}.`)
                    .join(" ")
                : "A pattern that another reader already uses is flagged before you add the reader."
            }
          >
            <Input
              appearance="underline"
              className={styles.monoInput}
              placeholder="**/*.log"
              value={pattern}
              onChange={(_, data) => setPattern(data.value)}
            />
          </Field>
          <div className={styles.actions}>
            <Button disabled={!complete || testSpec.isPending} onClick={() => testSpec.mutate()}>
              Test on matching files
            </Button>
            <Button
              appearance="primary"
              disabled={!complete || add.isPending || Boolean(writeDeniedReason)}
              title={writeDeniedReason ?? undefined}
              onClick={() => add.mutate()}
            >
              Add reader
            </Button>
          </div>
          {dryRun ? <TestResult tested={dryRun} /> : null}
          <span className={styles.muted}>Or from a terminal</span>
          <CommandLine
            label="command"
            command={addCommand({ file, cls, name, patterns, project: projectName })}
          />
        </section>
      </DrawerBody>
    </OverlayDrawer>
  );
};
