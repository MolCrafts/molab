/**
 * MolPlot's run view: the attempt's files and their series | the figure |
 * settings. Every checked series is drawn, one panel per Group by choice. In a
 * narrow host only the figure remains.
 */

import { Button, makeStyles, tokens } from "@fluentui/react-components";
import { ArrowDownloadRegular, CodeRegular } from "@fluentui/react-icons";
import type { RunViewProps } from "@molcrafts/molab-plugin";
import { type JSX, useCallback, useContext, useState } from "react";
import { BarGroup, BarPick, ViewBar, ViewScroll, WorkFrame } from "@/app/components/entity/view";
import { AttemptControl, CompactRun } from "@/components/run/RunOutputView";
import { RunViewState } from "@/components/run/RunViewState";
import { toast } from "@/components/ui/toast";
import { copyText } from "@/lib/copyText";
import { downloadText } from "@/lib/download";
import { GROUP_BY_OPTIONS, type GroupBy } from "./figure-model";
import { FigurePanel, panelTitleOf, SeriesPanel } from "./MolplotPanels";
import { MolplotStylePanel } from "./MolplotStyle";
import { DEFAULT_STYLE, type MolplotStyle } from "./panel-data";
import { SeriesTree } from "./SeriesTree";
import { type MolplotFigure, useMolplotFigure } from "./use-molplot-figure";

const useStyles = makeStyles({
  figure: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    rowGap: tokens.spacingVerticalM,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalS,
  },
});

/** The figure's document; the module that builds and draws it loads on first use. */
const documentOf = async (figure: MolplotFigure) => {
  const { figureDocument, figureSvg } = await import("./figure-export");
  const document = figureDocument(
    figure.panels.map((panel) => ({ panel, title: panelTitleOf(panel) })),
    figure.drawn,
  );
  return { document, svg: () => figureSvg(document) };
};

const failed = (reason: unknown): void => {
  toast.error(
    "Could not export the figure.",
    reason instanceof Error ? reason.message : String(reason),
  );
};

const FigureActions = ({
  figure,
  attemptId,
}: {
  figure: MolplotFigure;
  attemptId: string;
}): JSX.Element => {
  const disabled = figure.panels.length === 0;
  const copySpec = (): void => {
    documentOf(figure).then(
      ({ document }) => copyText(JSON.stringify(document, null, 2), "Vega-Lite spec"),
      failed,
    );
  };
  const save = (): void => {
    documentOf(figure)
      .then(({ svg }) => svg())
      .then((text) => downloadText(text, `${attemptId}.svg`, "image/svg+xml"))
      .catch(failed);
  };
  return (
    <BarGroup>
      <Button
        size="small"
        appearance="subtle"
        icon={<CodeRegular />}
        disabled={disabled}
        onClick={copySpec}
      >
        Copy spec
      </Button>
      <Button
        size="small"
        appearance="subtle"
        icon={<ArrowDownloadRegular />}
        disabled={disabled}
        onClick={save}
      >
        Export
      </Button>
    </BarGroup>
  );
};

export const MolplotView = ({ attempt, files }: RunViewProps): JSX.Element => {
  const styles = useStyles();
  const compact = useContext(CompactRun);
  const picker = useContext(AttemptControl);
  const [style, setStyle] = useState<MolplotStyle>(DEFAULT_STYLE);
  const [groupBy, setGroupBy] = useState<GroupBy>("quantity");
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);
  const figure = useMolplotFigure(attempt, files, style, groupBy, chosen);
  const patch = useCallback(
    (change: Partial<MolplotStyle>) => setStyle((current) => ({ ...current, ...change })),
    [],
  );
  const listed = figure.files.length > 0;
  return (
    <WorkFrame
      stacked={compact}
      bar={
        compact ? null : (
          <ViewBar
            label="MolPlot"
            end={<FigureActions figure={figure} attemptId={attempt.executionId} />}
          >
            {picker}
            <BarPick
              label="Group by"
              value={groupBy}
              options={GROUP_BY_OPTIONS}
              onChange={setGroupBy}
            />
          </ViewBar>
        )
      }
      left={
        listed && !compact ? (
          <SeriesTree files={figure.files} checked={figure.checked} onCheck={setChosen} />
        ) : undefined
      }
      right={
        listed && !compact ? (
          <MolplotStylePanel
            style={figure.drawn}
            onChange={patch}
            tasks={figure.tasks}
            timed={figure.timed}
          />
        ) : undefined
      }
    >
      {figure.state ? (
        <RunViewState state={figure.state} />
      ) : (
        <ViewScroll>
          <div className={styles.figure}>
            {figure.panels.map((panel) => (
              <SeriesPanel key={panel.id} panel={panel} style={figure.drawn} />
            ))}
            {figure.figures.map((file) => (
              <FigurePanel key={file.path} full path={file.path} color={file.color} />
            ))}
          </div>
        </ViewScroll>
      )}
    </WorkFrame>
  );
};
