import {
  Body1Strong,
  Button,
  Caption1,
  Divider,
  Dropdown,
  Label,
  makeStyles,
  mergeClasses,
  Option,
  Subtitle2,
  Tooltip,
  tokens,
  useId,
} from "@fluentui/react-components";
import { DismissRegular, type FluentIcon } from "@fluentui/react-icons";
import type { JSX, ReactNode } from "react";
import { ui } from "@/lib/ui-tokens";

/**
 * The parts every entity view is laid out from: one toolbar row, headed
 * sections on one 24 px inset, icon facts, a details pane under the content,
 * and the frame of a plugin view. Layout only; the controls are Fluent's.
 */

const useStyles = makeStyles({
  view: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
    minHeight: 0,
    overflow: "hidden",
  },
  scroll: { overflow: "auto", minHeight: 0, flexGrow: 1 },
  bar: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalL,
    flexShrink: 0,
    boxSizing: "border-box",
    minHeight: ui.row.touch,
    paddingInline: tokens.spacingHorizontalXXL,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    [ui.media.compact]: { flexWrap: "wrap", paddingInline: tokens.spacingHorizontalM },
  },
  grow: { flexGrow: 1 },
  divider: { flexGrow: 0, height: ui.glyph.large },
  group: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalXXS },
  pick: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalSNudge },
  dropdown: { minWidth: ui.column.count },
  section: {
    minWidth: 0,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingTop: tokens.spacingVerticalM,
    [ui.media.compact]: { paddingInline: tokens.spacingHorizontalM },
  },
  sectionGrow: { flexGrow: 1, minHeight: 0, display: "flex", flexDirection: "column" },
  heading: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    minHeight: ui.row.regular,
  },
  title: { margin: 0 },
  side: { minWidth: 0 },
  facts: { display: "grid", rowGap: tokens.spacingVerticalMNudge, alignContent: "start" },
  fact: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalMNudge,
    minWidth: 0,
    minHeight: ui.glyph.large,
  },
  factMark: { flexShrink: 0 },
  factIcon: {
    flexShrink: 0,
    fontSize: ui.glyph.large,
    color: tokens.colorNeutralForeground3,
  },
  factValue: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  },
  muted: { color: tokens.colorNeutralForeground3 },
  pane: {
    display: "flex",
    flexDirection: "column",
    flexShrink: 0,
    minHeight: 0,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  paneBar: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalMNudge,
    flexShrink: 0,
    minHeight: ui.row.touch,
    paddingLeft: tokens.spacingHorizontalXXL,
    paddingRight: tokens.spacingHorizontalL,
  },
  paneBody: {
    display: "grid",
    columnGap: tokens.spacingHorizontalXXXL,
    minHeight: 0,
    overflow: "auto",
    paddingInline: tokens.spacingHorizontalXXL,
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalL,
    [ui.media.stacked]: {
      gridTemplateColumns: "minmax(0, 1fr)",
      rowGap: tokens.spacingVerticalL,
    },
  },
  frame: { display: "grid", flexGrow: 1, minHeight: 0 },
  frameLeft: {
    minHeight: 0,
    overflow: "auto",
    borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    paddingTop: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalS,
  },
  frameRight: {
    display: "grid",
    alignContent: "start",
    rowGap: tokens.spacingVerticalXL,
    minHeight: 0,
    overflow: "auto",
    borderLeft: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalL,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  frameStacked: {
    borderLeft: "none",
    borderRight: "none",
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    maxHeight: ui.column.wide,
  },
});

/** Metadata text: Caption1 in the quiet foreground. */
export const Muted = ({
  children,
  className,
  title,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <Caption1 className={mergeClasses(styles.muted, className)} title={title}>
      {children}
    </Caption1>
  );
};

/** An icon-only toolbar action: the label is its tooltip and accessible name. */
export const IconAction = ({
  label,
  icon: Icon,
  disabled,
  className,
  onClick,
}: {
  label: string;
  icon: FluentIcon;
  disabled?: boolean;
  className?: string;
  onClick?: () => void;
}): JSX.Element => (
  <Tooltip content={label} relationship="label">
    <Button
      size="small"
      appearance="subtle"
      icon={<Icon />}
      disabled={disabled}
      className={className}
      onClick={onClick}
    />
  </Tooltip>
);

/** One tab body: a column that clips, so its own panes scroll. */
export const View = ({ children }: { children: ReactNode }): JSX.Element => (
  <div className={useStyles().view}>{children}</div>
);

/** The part of a view that scrolls. */
export const ViewScroll = ({ children }: { children: ReactNode }): JSX.Element => (
  <div className={useStyles().scroll}>{children}</div>
);

/** The one toolbar row of a view. `end` sits at the right edge. */
export const ViewBar = ({
  children,
  end,
  label = "View controls",
}: {
  children?: ReactNode;
  end?: ReactNode;
  label?: string;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <div role="toolbar" aria-label={label} className={styles.bar}>
      {children}
      <span className={styles.grow} />
      {end}
    </div>
  );
};

export const BarDivider = (): JSX.Element => <Divider vertical className={useStyles().divider} />;

/** Buttons that belong together in a toolbar. */
export const BarGroup = ({ children }: { children: ReactNode }): JSX.Element => (
  <div className={useStyles().group}>{children}</div>
);

/** A labelled dropdown in a toolbar or a settings column. */
export const BarPick = <Value extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
  disabled?: boolean;
}): JSX.Element => {
  const styles = useStyles();
  const id = useId("pick");
  return (
    <div className={styles.pick}>
      <Label id={id} size="small">
        {label}
      </Label>
      <Dropdown
        aria-labelledby={id}
        appearance="underline"
        size="small"
        className={styles.dropdown}
        disabled={disabled}
        value={options.find((option) => option.value === value)?.label ?? value}
        selectedOptions={[value]}
        onOptionSelect={(_, data) => {
          const next = options.find((option) => option.value === data.optionValue);
          if (next) onChange(next.value);
        }}
      >
        {options.map((option) => (
          <Option key={option.value} value={option.value}>
            {option.label}
          </Option>
        ))}
      </Dropdown>
    </div>
  );
};

/** A headed section of a view, on the page inset; `grow` fills the remaining height. */
export const ViewSection = ({
  title,
  controls,
  grow,
  children,
}: {
  title: string;
  /** Beside the title: a choice of grouping, a quiet count, an action. */
  controls?: ReactNode;
  grow?: boolean;
  children: ReactNode;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <section
      aria-label={title}
      className={mergeClasses(styles.section, grow && styles.sectionGrow)}
    >
      <div className={styles.heading}>
        <Body1Strong as="h2" className={styles.title}>
          {title}
        </Body1Strong>
        {controls}
      </div>
      {children}
    </section>
  );
};

/** A headed group inside a pane or side column; its controls sit at the right. */
export const PaneSection = ({
  title,
  controls,
  children,
}: {
  title: string;
  controls?: ReactNode;
  children: ReactNode;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <section aria-label={title} className={styles.side}>
      <div className={styles.heading}>
        <Body1Strong as="h3" className={mergeClasses(styles.title, styles.grow)}>
          {title}
        </Body1Strong>
        {controls}
      </div>
      {children}
    </section>
  );
};

/** Icon facts in one column. */
export const FactList = ({ children }: { children: ReactNode }): JSX.Element => (
  <div className={useStyles().facts}>{children}</div>
);

/** One fact: its icon names it (tooltip and accessible name), the value is the text. */
export const Fact = ({
  icon: Icon,
  label,
  children,
}: {
  icon: FluentIcon;
  label: string;
  children: ReactNode;
}): JSX.Element | null => {
  const styles = useStyles();
  if (children === null || children === undefined || children === "") return null;
  return (
    <div className={styles.fact}>
      <Tooltip content={label} relationship="label">
        <span role="img" className={mergeClasses(styles.fact, styles.factMark)}>
          <Icon className={styles.factIcon} />
        </span>
      </Tooltip>
      <span className={styles.factValue}>{children}</span>
    </div>
  );
};

/**
 * What the selected item of a view says, in a pane under it: a title row with
 * actions and Close, then columns (`columns` is a grid template).
 */
export const DetailPane = ({
  title,
  aside,
  actions,
  onClose,
  height,
  columns = "minmax(0, 1fr)",
  children,
}: {
  title: string;
  /** Beside the title: a status badge, a quiet description. */
  aside?: ReactNode;
  actions?: ReactNode;
  onClose?: () => void;
  height?: number;
  columns?: string;
  children: ReactNode;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <section aria-label={title} className={styles.pane} style={{ height }}>
      <div className={styles.paneBar}>
        <Subtitle2 as="h2" className={styles.title}>
          {title}
        </Subtitle2>
        {aside}
        <span className={styles.grow} />
        {actions}
        {onClose && <IconAction label="Close" icon={DismissRegular} onClick={onClose} />}
      </div>
      <div className={styles.paneBody} style={{ gridTemplateColumns: columns }}>
        {children}
      </div>
    </section>
  );
};

/** A plugin view: its toolbar, then files or facts | the work | settings. */
export const WorkFrame = ({
  bar,
  left,
  right,
  stacked = false,
  children,
}: {
  bar: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  /** One column, for a narrow host. */
  stacked?: boolean;
  children: ReactNode;
}): JSX.Element => {
  const styles = useStyles();
  const side = ui.pane.initial;
  const template = [left ? side : null, "minmax(0, 1fr)", right ? side : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={styles.view}>
      {bar}
      <div
        className={styles.frame}
        style={stacked ? { overflow: "auto" } : { gridTemplateColumns: template }}
      >
        {left && (
          <div className={mergeClasses(styles.frameLeft, stacked && styles.frameStacked)}>
            {left}
          </div>
        )}
        <div className={styles.view}>{children}</div>
        {right && (
          <div className={mergeClasses(styles.frameRight, stacked && styles.frameStacked)}>
            {right}
          </div>
        )}
      </div>
    </div>
  );
};
