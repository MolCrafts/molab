import { Field, makeStyles, Select, tokens } from "@fluentui/react-components";
import { CompactRun, RunOutputFiles, RunOutputView } from "@/components/run/RunOutputView";

/**
 * MolPlot's run view (L14 v6): files | one figure | style.
 *
 * Files (left) — the attempt's files MolPlot reads, each checkable in its
 * legend colour. Figure (centre) — every series of every checked file and the
 * run's own Vega-Lite figures, as panels; Group by at its top right, the
 * legend beside it. Style (right, closable) — lines, axes, numbers, data.
 * There are no tabs, toolbars or summary lines. In a compact run page only
 * the figure and its legend remain, and side-by-side panels stack.
 */

import { DataLineRegular, DocumentTextRegular } from "@fluentui/react-icons";
import type { RunViewProps } from "@molcrafts/molab-plugin";

import { type JSX, useCallback, useContext, useMemo, useState } from "react";
import { formatBytes } from "@/lib/format-bytes";
import { GROUP_BY_OPTIONS, type GroupBy } from "./figure-model";
import { FigurePanel, SeriesPanel } from "./MolplotPanels";
import { MolplotStylePanel } from "./MolplotStyle";
import { DEFAULT_STYLE, type MolplotStyle } from "./panel-data";
import { type MolplotFigure, useMolplotFigure, type ViewFile } from "./use-molplot-figure";

const useLayoutStyles = makeStyles({
  panels: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 16rem),1fr))",
    gap: tokens.spacingHorizontalM,
  },
  column: {
    display: "flex",
    flexDirection: "column",
  },
});

const fileItem = (file: ViewFile, unchecked: ReadonlySet<string>) => ({
  id: file.path,
  label: file.label,
  meta: file.error ? "unreadable" : file.size === null ? undefined : formatBytes(file.size),
  color: file.color,
  checked: !unchecked.has(file.path),
  icon: file.figure ? (
    <DataLineRegular fontSize={14} aria-hidden />
  ) : (
    <DocumentTextRegular fontSize={14} aria-hidden />
  ),
});

const Figure = ({ figure }: { figure: MolplotFigure }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const wide = figure.panels.length + figure.figures.length === 1;
  const panels = [
    ...figure.panels.map((panel) => (
      <SeriesPanel key={panel.id} panel={panel} style={figure.drawn} wide={wide} />
    )),
    ...figure.figures.map((file) => (
      <FigurePanel key={file.path} path={file.path} color={file.color} wide={wide} />
    )),
  ];
  return wide ? (
    <div className={layoutStyles.column}>{panels}</div>
  ) : (
    <div className={layoutStyles.panels}>{panels}</div>
  );
};

const useToggleSet = (): [ReadonlySet<string>, (id: string) => void] => {
  const [set, setSet] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = useCallback((id: string) => {
    setSet((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  return [set, toggle];
};

export const MolplotView = ({ attempt, files: matched }: RunViewProps): JSX.Element => {
  const [style, setStyle] = useState<MolplotStyle>(DEFAULT_STYLE);
  const [groupBy, setGroupBy] = useState<GroupBy>("quantity");
  const [unchecked, toggleFile] = useToggleSet();
  const figure = useMolplotFigure(attempt, matched, style, groupBy, unchecked);
  // A narrow column keeps only the figures and their legend.
  const compact = useContext(CompactRun);
  const patchStyle = useCallback(
    (patch: Partial<MolplotStyle>) => setStyle((current) => ({ ...current, ...patch })),
    [],
  );
  const items = useMemo(
    () => figure.files.map((file) => fileItem(file, unchecked)),
    [figure.files, unchecked],
  );

  const files = <RunOutputFiles items={items} mode="check" onSelect={toggleFile} />;
  const stylePanel = (
    <MolplotStylePanel
      style={figure.drawn}
      onChange={patchStyle}
      tasks={figure.tasks}
      timed={figure.timed}
    />
  );
  const groupMenu = (
    <Field label={"Group by"}>
      <Select
        appearance="underline"
        value={groupBy}
        onChange={(_, d) => {
          const option = GROUP_BY_OPTIONS.find((item) => item.value === d.value);
          if (option) setGroupBy(option.value);
        }}
      >
        {GROUP_BY_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </Field>
  );

  return (
    <RunOutputView
      files={compact ? null : files}
      // Each panel carries its legend inside the plot (Foundations · Charts).
      header={null}
      actions={compact ? null : groupMenu}
      style={stylePanel}
      state={figure.state}
    >
      <Figure figure={figure} />
    </RunOutputView>
  );
};
