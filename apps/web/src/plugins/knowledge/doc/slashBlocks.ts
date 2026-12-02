/**
 * What "/" inserts on a knowledge page (L10), beyond Crepe's own text blocks:
 * every `<molab-…>` component (as a leaf directive) and the MkDocs blocks
 * (admonitions, content tabs).
 */

import {
  CheckmarkCircleRegular,
  DismissCircleRegular,
  DocumentTextRegular,
  EditRegular,
  ErrorCircleRegular,
  type FluentIcon,
  InfoRegular,
  LightbulbRegular,
  WindowHeaderHorizontalRegular,
} from "@fluentui/react-icons";
import { formatComponent } from "./blocks";
import { DOC_COMPONENTS } from "./registry";

export interface SlashBlock {
  key: string;
  label: string;
  icon: FluentIcon;
  /** The block's markdown (no surrounding blank lines). */
  markdown: () => string;
}

const admonition = (type: string, title: string, icon: FluentIcon): SlashBlock => ({
  key: `admonition-${type}`,
  label: title,
  icon,
  markdown: () => `!!! ${type} "${title}"\n    Write here.`,
});

export const SLASH_BLOCKS: readonly SlashBlock[] = [
  ...DOC_COMPONENTS.map(
    (spec): SlashBlock => ({
      key: spec.name,
      label: spec.label,
      icon: spec.icon,
      markdown: () => formatComponent(spec.name, { ...spec.template }),
    }),
  ),
  admonition("note", "Note", EditRegular),
  admonition("abstract", "Abstract", DocumentTextRegular),
  admonition("info", "Info", InfoRegular),
  admonition("tip", "Tip", LightbulbRegular),
  admonition("success", "Success", CheckmarkCircleRegular),
  admonition("warning", "Warning", ErrorCircleRegular),
  admonition("failure", "Failure", DismissCircleRegular),
  {
    key: "tabs",
    label: "Tabs",
    icon: WindowHeaderHorizontalRegular,
    markdown: () => '=== "First"\n\n    Write here.\n\n=== "Second"\n\n    Write here.',
  },
];
