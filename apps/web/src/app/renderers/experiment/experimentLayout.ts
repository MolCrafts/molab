/**
 * Layout shared by the experiment tabs: the page inset, section headings
 * (16 / semibold, a muted 12 caption beside), hairline lists, muted text and
 * job ids in muted monospace. Fluent tokens only; no cards, no grey panels.
 */
import { makeStyles, shorthands, tokens } from "@fluentui/react-components";

export const useExperimentLayout = makeStyles({
  page: {
    boxSizing: "border-box",
    height: "100%",
    minHeight: "0",
    overflow: "auto",
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalL,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
  },
  stack: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXXL,
    minWidth: "0",
  },
  section: { display: "flex", flexDirection: "column", minWidth: "0" },
  heading: {
    display: "flex",
    alignItems: "baseline",
    gap: tokens.spacingHorizontalS,
    margin: "0",
    minHeight: "32px",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  headingRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    minHeight: "32px",
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground3,
  },
  muted: { color: tokens.colorNeutralForeground3 },
  small: { fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200 },
  job: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
    whiteSpace: "nowrap",
  },
  mono: { fontFamily: tokens.fontFamilyMonospace },
  spacer: { flex: "1" },
  list: {
    listStyle: "none",
    margin: "0",
    padding: "0",
    ...shorthands.borderTop("1px", "solid", tokens.colorNeutralStroke2),
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    minHeight: "34px",
    paddingBlock: tokens.spacingVerticalXS,
    ...shorthands.borderBottom("1px", "solid", tokens.colorNeutralStroke2),
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    minWidth: "0",
  },
  label: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  numeric: { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  glyphCount: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
    fontVariantNumeric: "tabular-nums",
  },
  glyphs: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalM },
});
