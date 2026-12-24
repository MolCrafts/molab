import { makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { ui } from "@/lib/ui-tokens";

/**
 * `<molab-params run=…>` (L10): a parameter set, as code. With `run` it is that
 * run's parameters; without, every other attribute is a row
 * (`::molab-params{ensemble="nve, nvt" steps=500}`).
 */

import { OptionsRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import type { DocComponentProps, DocComponentSpec } from "../context";
import { ComponentFrame, ComponentNotice } from "../frame";
import { useDocRun } from "./docRuns";
import { formatCell } from "./runQuery";

const useLayoutStyles = makeStyles({
  dl: {
    "& > :not(:last-child)": {
      borderBottomStyle: "solid",
      borderTopStyle: "solid",
      borderTopWidth: ui.marker.hairline,
      borderBottomWidth: ui.marker.hairline,
      ...shorthands.borderColor(tokens.colorNeutralStroke2),
    },
  },
  row: {
    display: "flex",
    height: ui.row.small,
    alignItems: "center",
    gap: tokens.spacingHorizontalL,
    paddingInline: tokens.spacingHorizontalM,
    fontFamily: tokens.fontFamilyMonospace,
  },
  dt: {
    width: ui.column.identity,
    flex: "none",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: tokens.colorNeutralForeground2,
  },
  dd: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: tokens.colorNeutralForeground1,
  },
});

const NAME = "molab-params";

interface ParamRow {
  key: string;
  value: string;
}

const ParamList = ({ rows, label }: { rows: readonly ParamRow[]; label: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <ComponentFrame label={label}>
      <dl className={layoutStyles.dl}>
        {rows.map((row) => (
          <div key={row.key} className={layoutStyles.row}>
            <dt className={layoutStyles.dt} title={row.key}>
              {row.key}
            </dt>
            <dd className={layoutStyles.dd} title={row.value}>
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </ComponentFrame>
  );
};

const RunParams = ({ refText }: { refText: string }): JSX.Element => {
  const run = useDocRun(refText);
  if (!run)
    return (
      <ErrorBar
        sentence="Could not display the parameters."
        explanation={`${refText} does not resolve.`}
      />
    );
  const rows = Object.entries(run.parameters ?? {}).map(([key, value]) => ({
    key,
    value: formatCell(value).text,
  }));
  if (rows.length === 0) {
    return <ComponentNotice name={NAME}>This run has no parameters.</ComponentNotice>;
  }
  return <ParamList rows={rows} label={`Parameters of ${run.title || run.name || run.id}`} />;
};

export const Params = ({ attrs }: DocComponentProps): JSX.Element => {
  if (attrs.run) return <RunParams refText={attrs.run} />;
  const rows = Object.entries(attrs).map(([key, value]) => ({ key, value }));
  if (rows.length === 0) {
    return (
      <ErrorBar
        sentence="Could not display the parameters."
        explanation="Needs run=molab:run/… or one attribute per parameter."
      />
    );
  }
  return <ParamList rows={rows} label="Parameters" />;
};

export const paramsSpec: DocComponentSpec = {
  name: NAME,
  label: "Parameters",
  description: "A parameter set as code: a run's parameters, or the ones written here",
  keywords: ["params", "parameters", "config", "settings", "run"],
  icon: OptionsRegular,
  template: { run: "molab:run/" },
  Component: Params,
};
