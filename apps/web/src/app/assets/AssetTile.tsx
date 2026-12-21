import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";
/** An asset kind's icon on its tinted tile (L08). */

import type { JSX } from "react";
import { ASSET_KIND_META, type AssetKind } from "./assetKinds";

const useLayoutStyles = makeStyles({
  sm: {
    fontSize: ui.glyph.small,
    width: ui.row.compact,
    height: ui.row.compact,
    borderRadius: tokens.borderRadiusMedium,
  },
  md: {
    fontSize: ui.glyph.regular,
    width: ui.row.regular,
    height: ui.row.regular,
    borderRadius: tokens.borderRadiusMedium,
  },
  lg: {
    fontSize: ui.row.compact,
    width: ui.row.spacious,
    height: ui.row.spacious,
    borderRadius: tokens.borderRadiusXLarge,
  },
  row: {
    display: "flex",
    flex: "none",
    alignItems: "center",
    justifyContent: "center",
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
  },
});

export const AssetTile = ({
  kind,
  size = "md",
}: {
  kind: AssetKind;
  size?: "sm" | "md" | "lg";
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const meta = ASSET_KIND_META[kind];
  const Icon = meta.icon;
  return (
    <span
      className={mergeClasses(layoutStyles.row, layoutStyles[size])}
      style={{ backgroundColor: meta.ground, color: meta.ink }}
    >
      <Icon aria-hidden />
    </span>
  );
};

/** The kind icon alone, in its ink (rows, tabs, the side bar). */
export const AssetKindIcon = ({
  kind,
  className,
}: {
  kind: AssetKind;
  className?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const meta = ASSET_KIND_META[kind];
  const Icon = meta.icon;
  return (
    <Icon
      aria-label={meta.label}
      className={mergeClasses(layoutStyles.icon, className)}
      color={meta.ink}
    />
  );
};
