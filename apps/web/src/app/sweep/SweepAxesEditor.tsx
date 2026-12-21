/**
 * The axis rows of a sweep. The dialog owns the draft; this only edits it.
 */
import {
  Button,
  Input,
  Label,
  makeStyles,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { AddRegular, DismissRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { ui } from "@/lib/ui-tokens";

import { type AxisDraft, axisDraft } from "./grid";

const useLayoutStyles = makeStyles({
  grid: {
    display: "grid",
    gap: tokens.spacingHorizontalM,
  },
  fieldset: {
    display: "grid",
    gap: tokens.spacingHorizontalS,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    padding: tokens.spacingHorizontalM,
  },
  legend: {
    paddingInline: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  sweepAxesEditorGrid: {
    display: "grid",
    gap: tokens.spacingHorizontalS,
    [ui.media.regular]: {
      gridTemplateColumns: `minmax(0,${ui.column.readout}) minmax(0,1fr) auto`,
      alignItems: "flex-end",
    },
  },
  sweepAxesEditorGrid2: {
    display: "grid",
    gap: tokens.spacingHorizontalXS,
  },
});

export interface SweepAxesEditorProps {
  drafts: readonly AxisDraft[];
  disabled?: boolean;
  onChange: (drafts: AxisDraft[]) => void;
}

export const SweepAxesEditor = ({
  drafts,
  disabled = false,
  onChange,
}: SweepAxesEditorProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const update = (id: string, patch: Partial<AxisDraft>): void => {
    onChange(drafts.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)));
  };

  return (
    <div className={layoutStyles.grid}>
      {drafts.map((draft, index) => (
        <fieldset key={draft.id} className={layoutStyles.fieldset}>
          <legend className={layoutStyles.legend}>Axis {index + 1}</legend>
          <div className={layoutStyles.sweepAxesEditorGrid}>
            <div className={layoutStyles.sweepAxesEditorGrid2}>
              <Label htmlFor={`sweep-name-${draft.id}`}>Name</Label>
              <Input
                appearance="underline"
                id={`sweep-name-${draft.id}`}
                value={draft.name}
                disabled={disabled}
                onChange={(event) => update(draft.id, { name: event.target.value })}
              />
            </div>
            <div className={layoutStyles.sweepAxesEditorGrid2}>
              <Label htmlFor={`sweep-values-${draft.id}`}>Values</Label>
              <Input
                appearance="underline"
                id={`sweep-values-${draft.id}`}
                value={draft.valuesText}
                disabled={disabled}
                placeholder="0.1, 0.2, 0.3"
                onChange={(event) => update(draft.id, { valuesText: event.target.value })}
              />
            </div>
            <Tooltip content="Remove" relationship="label">
              <Button
                icon={<DismissRegular aria-hidden />}
                type="button"
                disabled={disabled || drafts.length === 1}
                onClick={() => onChange(drafts.filter((item) => item.id !== draft.id))}
                appearance="subtle"
                size="small"
              />
            </Tooltip>
          </div>
        </fieldset>
      ))}
      <Button
        icon={<AddRegular aria-hidden />}
        type="button"
        disabled={disabled}
        onClick={() =>
          onChange([...drafts, axisDraft(`axis-${drafts.length}-${drafts.at(-1)?.id ?? "0"}`)])
        }
        appearance="subtle"
        size="small"
      >
        Add axis
      </Button>
    </div>
  );
};
