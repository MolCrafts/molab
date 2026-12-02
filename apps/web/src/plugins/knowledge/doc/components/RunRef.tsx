import { makeStyles, tokens } from "@fluentui/react-components";
import { FailureMessage } from "@/components/FailureMessage";
import { occurrences } from "@/lib/occurrences";
/**
 * `<molab-run-ref ref=… label=…>` (L10): one `molab:` reference — or several,
 * `refs="a b c"` — as chips in a row. A click previews, a double-click opens.
 */

import { LinkRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import type { DocComponentProps, DocComponentSpec } from "../context";
import { RefChip } from "../RefChip";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
});

const NAME = "molab-run-ref";

const refsOf = (attrs: Readonly<Record<string, string>>): string[] =>
  [attrs.ref ?? "", ...(attrs.refs ?? "").split(/\s+/)].map((ref) => ref.trim()).filter(Boolean);

export const RunRef = ({ attrs }: DocComponentProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const refs = refsOf(attrs);
  if (refs.length === 0) {
    return (
      <FailureMessage
        title="Could not resolve the run reference"
        explanation="Needs a ref=molab:… attribute."
      />
    );
  }
  // A label names a single chip; on a row of several it would name them all alike.
  const label = refs.length === 1 ? attrs.label : undefined;
  return (
    <div className={layoutStyles.row}>
      {occurrences(refs, String).map(({ value: ref, key }) => (
        <RefChip key={key} refText={ref}>
          {label || undefined}
        </RefChip>
      ))}
    </div>
  );
};

export const runRefSpec: DocComponentSpec = {
  name: NAME,
  label: "Run reference",
  description: "A run, attempt, experiment or asset by its molab: ref — a click previews it",
  keywords: ["ref", "run", "link", "chip", "experiment", "asset"],
  icon: LinkRegular,
  template: { ref: "molab:run/" },
  Component: RunRef,
};
