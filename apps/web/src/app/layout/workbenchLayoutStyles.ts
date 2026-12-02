import { tokens } from "@fluentui/react-components";

/** Layout shared by workbench tables and their detail panels. */
export const workbenchLayout = {
  panelInset: {
    paddingBlock: tokens.spacingVerticalXL,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  propertyGrid: {
    display: "grid",
    maxWidth: "70ch",
    gridTemplateColumns: "fit-content(40%) minmax(0, 1fr)",
  },
  compactIcon: {
    width: "0.875rem",
    height: "0.875rem",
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
