import { tokens, typographyStyles } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

const panelInset = {
  paddingBlock: tokens.spacingVerticalXL,
  paddingInline: tokens.spacingHorizontalXXL,
} as const;

/** Shared by every document-style entity tab. Full-bleed editors own their inner panes. */
export const workbenchLayout = {
  readouts: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalL,
    margin: 0,
    padding: tokens.spacingHorizontalL,
    backgroundColor: tokens.colorNeutralBackground2,
    borderRadius: tokens.borderRadiusLarge,
  },
  readout: {
    display: "flex",
    flexDirection: "column",
    flex: `1 1 ${ui.column.readout}`,
    minWidth: 0,
    gap: tokens.spacingVerticalXS,
    overflowWrap: "anywhere",
  },
  readoutValue: {
    ...typographyStyles.subtitle1,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    margin: 0,
    fontVariantNumeric: "tabular-nums",
  },
  sectionTitle: {
    margin: 0,
    ...typographyStyles.subtitle2,
  },
  panelInset,
  entityTab: {
    ...panelInset,
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    alignContent: "start",
    gap: tokens.spacingVerticalXL,
    boxSizing: "border-box",
    minHeight: 0,
    minWidth: 0,
    overflow: "auto",
  },
  propertyGrid: {
    display: "grid",
    maxWidth: ui.prose.detail,
    gridTemplateColumns: `fit-content(${ui.ratio.label}) minmax(0, 1fr)`,
  },
  compactIcon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  panelScroll: {
    minHeight: "0",
    flex: "1",
    overflow: "auto",
  },
  truncatedLabel: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  metadata: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  inlineDetails: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  selectedRunRow: {
    backgroundColor: tokens.colorBrandBackground2,
    "&:hover": {
      backgroundColor: tokens.colorBrandBackground2,
    },
  },
} as const;
