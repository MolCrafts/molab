import { makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { ui } from "@/lib/ui-tokens";

/**
 * `<molab-figure src=… caption=…>` (L10): an image with a caption bar. `src` is
 * a path relative to the document (served through the workspace file blob
 * route) or a `molab:` asset ref (served through the asset's download route).
 */

import { ImageRegular } from "@fluentui/react-icons";
import { type JSX, useState } from "react";
import { assetsApi } from "@/api/assets";
import type { RendererSnapshot } from "@/app/types";
import { isMolabRef, type MolabRefTarget } from "@/lib/molab-ref";
import { proxyKnowledgeImageUrl } from "../../knowledgeMedia";
import { type DocComponentProps, type DocComponentSpec, useDoc } from "../context";

import { ComponentFrame } from "../frame";
import { resolveDocRef } from "../RefChip";

const useLayoutStyles = makeStyles({
  img: {
    marginInline: "auto",
    display: "block",
    height: "auto",
    maxWidth: "100%",
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalSNudge,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
  },
  label: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

const NAME = "molab-figure";

type Source = { url: string } | { problem: string };

const assetSource = (
  ref: string,
  refIndex: ReadonlyMap<string, MolabRefTarget>,
  snapshot: RendererSnapshot,
): Source => {
  const assets = snapshot.assets ?? [];
  const target = resolveDocRef(ref, refIndex, snapshot)?.target;
  const asset =
    assets.find((item) => item.ref === ref) ??
    (target?.kind === "asset" ? assets.find((item) => item.id === target.assetId) : undefined);
  if (!asset) return { problem: `${ref} does not resolve.` };
  return { url: assetsApi.downloadUrl(asset.id) };
};

const Picture = ({
  url,
  caption,
  alt,
}: {
  url: string;
  caption: string | undefined;
  alt: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  // Whether the browser could draw the bytes is UI state, not server data.
  const [broken, setBroken] = useState(false);
  if (broken)
    return (
      <ErrorBar sentence="Could not display the figure." explanation={`Cannot show ${alt}.`} />
    );
  return (
    <ComponentFrame label={caption || alt}>
      <img src={url} alt={alt} onError={() => setBroken(true)} className={layoutStyles.img} />
      {caption ? (
        <div className={layoutStyles.row}>
          <ImageRegular aria-hidden className={layoutStyles.icon} />
          <span className={layoutStyles.label}>{caption}</span>
        </div>
      ) : null}
    </ComponentFrame>
  );
};

export const Figure = ({ attrs }: DocComponentProps): JSX.Element => {
  const doc = useDoc();
  const src = attrs.src?.trim();
  if (!src)
    return (
      <ErrorBar sentence="Could not display the figure." explanation="Needs a src= attribute." />
    );
  const source: Source = isMolabRef(src)
    ? assetSource(src, doc.refIndex, doc.snapshot)
    : { url: proxyKnowledgeImageUrl(doc.relPath, src) };
  if ("problem" in source)
    return <ErrorBar sentence="Could not display the figure." explanation={source.problem} />;
  // Keyed by the URL so a new src starts unbroken.
  return (
    <Picture
      key={source.url}
      url={source.url}
      caption={attrs.caption}
      alt={attrs.alt || attrs.caption || src}
    />
  );
};

export const figureSpec: DocComponentSpec = {
  name: NAME,
  label: "Figure",
  description: "An image beside the document, or an asset, with its caption",
  keywords: ["figure", "image", "picture", "plot", "asset", "caption"],
  icon: ImageRegular,
  template: { src: "", caption: "" },
  Component: Figure,
};
