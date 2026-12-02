import { makeStyles, mergeClasses } from "@fluentui/react-components";
/** An asset kind's icon on its tinted tile (L08). */

import type { JSX } from "react";
import { ASSET_KIND_META, type AssetKind } from "./assetKinds";

const useLayoutStyles = makeStyles({
  sm: { fontSize: "14px", width: "24px", height: "24px", borderRadius: "2px" },
  md: { fontSize: "16px", width: "32px", height: "32px", borderRadius: "4px" },
  lg: { fontSize: "24px", width: "48px", height: "48px", borderRadius: "8px" },
  row: {
    display: "flex",
    flex: "none",
    alignItems: "center",
    justifyContent: "center",
  },
  icon: {
    width: "0.875rem",
    height: "0.875rem",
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
