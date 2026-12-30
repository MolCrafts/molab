import { makeStyles, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import { ui } from "@/lib/ui-tokens";
import { ASSET_KIND_META, type AssetKind } from "./assetKinds";

const useStyles = makeStyles({
  icon: { flexShrink: 0, fontSize: ui.glyph.regular, color: tokens.colorNeutralForeground2 },
});

/** An asset kind's icon, named by the kind. */
export const AssetKindIcon = ({ kind }: { kind: AssetKind }): JSX.Element => {
  const { icon: Icon, label } = ASSET_KIND_META[kind];
  return <Icon aria-label={label} className={useStyles().icon} />;
};
