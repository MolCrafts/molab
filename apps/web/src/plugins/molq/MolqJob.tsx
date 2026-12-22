import { makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { StatusBadge } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

/**
 * The job (L14 Molq): the verdict line (in the view's top row), the lifetime
 * bar drawn from the times the record holds, and the submission facts.
 */

import type { JSX } from "react";
import type { ExecutionResponse } from "@/api/generated/models/ExecutionResponse";
import { statusColor, statusSpec } from "@/app/status/vocabulary";
import { formatDuration } from "@/lib/format";
import { jobSeconds, jobVerdict, type Lifetime, lifetime, submissionFacts } from "./job";

const useLayoutStyles = makeStyles({
  h2: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  detail: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontVariantNumeric: "tabular-nums",
  },
  column: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalS,
  },
  content: {
    position: "relative",
    height: ui.glyph.tiny,
  },
  overlay: {
    position: "absolute",
    top: tokens.spacingVerticalXS,
    height: ui.marker.tiny,
    borderRadius: tokens.borderRadiusCircular,
  },
  lifetimeBarOverlay: {
    position: "absolute",
    top: "0",
    width: ui.glyph.tiny,
    height: ui.glyph.tiny,
    transform: `translateX(${ui.offset.center})`,
    borderRadius: tokens.borderRadiusCircular,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.rule),
    ...shorthands.borderColor("currentcolor"),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  caption: {
    containerType: "inline-size",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  lifetimeBarContent: {
    position: "relative",
    display: "none",
    height: ui.glyph.regular,
    [ui.media.expandedPane]: {
      display: "block",
    },
  },
  lifetimeBarOverlay2: {
    position: "absolute",
    top: "0",
    whiteSpace: "nowrap",
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalXS,
    [ui.media.expandedPane]: {
      display: "none",
    },
  },
  lifetimeBarDetail: {
    whiteSpace: "nowrap",
  },
  molqJobColumn: {
    display: "flex",
    maxWidth: ui.measure.document,
    flexDirection: "column",
    gap: tokens.spacingHorizontalXXL,
    paddingTop: tokens.spacingVerticalL,
  },
  lifetime: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingHorizontalM,
  },
  h3: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  submission: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingHorizontalS,
  },
});

/** Status glyph + "Job 421337 on hpc-slurm". */
export const MolqVerdict = ({
  status,
  executor,
}: {
  status: string;
  executor: Record<string, string>;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <h2 className={layoutStyles.h2}>
      <StatusBadge status={status} />
      <span className={layoutStyles.label}>{jobVerdict(executor)}</span>
    </h2>
  );
};

/** The job's wall time, at the right of the verdict line; nothing when unknown. */
export const MolqDuration = ({
  record,
}: {
  record: ExecutionResponse | undefined;
}): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const seconds = jobSeconds(record);
  return seconds === null ? null : (
    <span className={layoutStyles.detail}>{formatDuration(seconds)}</span>
  );
};

const labelPlace = (fraction: number): string =>
  fraction <= 0.15 ? "" : fraction >= 0.85 ? "-translate-x-full" : "-translate-x-1/2";

const LifetimeBar = ({ value, status }: { value: Lifetime; status: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const tone = statusSpec(status).tone;
  return (
    <div className={layoutStyles.column}>
      <div className={layoutStyles.content}>
        {value.segments.map((segment) => (
          <span
            key={`${segment.from}-${segment.to}`}
            className={layoutStyles.overlay}
            style={{
              backgroundColor:
                segment.kind === "run" ? statusColor(tone) : tokens.colorNeutralStroke1,
              left: `${segment.from * 100}%`,
              width: `${(segment.to - segment.from) * 100}%`,
            }}
          />
        ))}
        {value.points.map((point) => (
          <span
            key={point.key}
            title={`${point.key} ${point.iso}`}
            className={layoutStyles.lifetimeBarOverlay}
            style={{
              color: point.key === "submitted" ? tokens.colorNeutralForeground3 : statusColor(tone),
              left: `${point.fraction * 100}%`,
            }}
          />
        ))}
      </div>
      {/* Under its marker where the bar is wide enough to read; a wrapped line where not. */}
      <div className={layoutStyles.caption}>
        <div className={layoutStyles.lifetimeBarContent}>
          {value.labels.map((label) => (
            <span
              key={label.text}
              className={mergeClasses(layoutStyles.lifetimeBarOverlay2, labelPlace(label.fraction))}
              style={{ left: `${label.fraction * 100}%` }}
            >
              {label.text}
            </span>
          ))}
        </div>
        <div className={layoutStyles.row}>
          {value.labels.map((label) => (
            <span key={label.text} className={layoutStyles.lifetimeBarDetail}>
              {label.text}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};

export const MolqJob = ({
  record,
  status,
  executor,
}: {
  record: ExecutionResponse | undefined;
  status: string;
  executor: Record<string, string>;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const value = lifetime(record);
  const facts = submissionFacts(executor);
  return (
    <div className={layoutStyles.molqJobColumn}>
      {value.points.length > 0 ? (
        <section aria-label="Lifetime" className={layoutStyles.lifetime}>
          <h3 className={layoutStyles.h3}>Lifetime</h3>
          <LifetimeBar value={value} status={status} />
        </section>
      ) : null}
      {facts.length > 0 ? (
        <section aria-label="Submission" className={layoutStyles.submission}>
          <h3 className={layoutStyles.h3}>Submission</h3>
          <dl>
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </div>
  );
};
