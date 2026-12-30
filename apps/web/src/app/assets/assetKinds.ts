/**
 * What an asset is, for people (L08): a structure, a table, model weights, an
 * image, text, or plain data. Decided from the name and the recorded media
 * type; the kind picks the icon and the preview.
 */

import {
  BoardRegular,
  BracesRegular,
  CubeRegular,
  DatabaseRegular,
  DocumentTableRegular,
  DocumentTextRegular,
  type FluentIcon,
  ImageRegular,
} from "@fluentui/react-icons";
import { isStructurePreviewName } from "@/lib/structure-files";

export type AssetKind = "structure" | "table" | "model" | "image" | "json" | "text" | "data";

export interface AssetKindMeta {
  label: string;
  icon: FluentIcon;
}

export const ASSET_KIND_META: Record<AssetKind, AssetKindMeta> = {
  structure: {
    label: "Structure",
    icon: CubeRegular,
  },
  table: {
    label: "Table",
    icon: DocumentTableRegular,
  },
  model: {
    label: "Model weights",
    icon: BoardRegular,
  },
  image: {
    label: "Image",
    icon: ImageRegular,
  },
  json: {
    label: "JSON",
    icon: BracesRegular,
  },
  text: {
    label: "Text",
    icon: DocumentTextRegular,
  },
  data: {
    label: "Data",
    icon: DatabaseRegular,
  },
};

const TABLE = /\.(csv|tsv)$/i;
const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp)$/i;
const MODEL = /\.(pt|pth|ckpt|onnx|safetensors|h5|keras|pb|joblib|pkl|pickle|npz)$/i;
const TEXT = /\.(txt|log|out|err|md|markdown|jsonl|ya?ml|toml|ini|cfg|py|sh|tex|in)$/i;

/** The kind of an asset, from its name first and its media type second. */
export const assetKindOf = (name: string, mediaType?: string | null): AssetKind => {
  const media = (mediaType ?? "").toLowerCase();
  if (isStructurePreviewName(name) || media.startsWith("chemical/")) return "structure";
  if (TABLE.test(name) || media === "text/csv" || media === "text/tab-separated-values")
    return "table";
  if (IMAGE.test(name) || media.startsWith("image/")) return "image";
  if (MODEL.test(name)) return "model";
  if (/\.json$/i.test(name) || media === "application/json") return "json";
  if (TEXT.test(name) || media.startsWith("text/")) return "text";
  return "data";
};

/** The name that carries the extension: the payload file's, else the title. */
export const assetFileName = (asset: { name: string; file?: string }): string =>
  asset.file?.split("/").filter(Boolean).at(-1) || asset.name;

/** An asset summary's kind (file name first, then media type). */
export const kindOfAsset = (asset: {
  name: string;
  file?: string;
  mediaType?: string | null;
}): AssetKind => assetKindOf(assetFileName(asset), asset.mediaType);
