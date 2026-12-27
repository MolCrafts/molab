import { Combobox, makeStyles, Option, Text } from "@fluentui/react-components";
import { type JSX, useMemo, useState } from "react";
import { Muted } from "@/app/components/entity/view";
import { ui } from "@/lib/ui-tokens";
import { searchResearchNodes } from "./graph-search";
import type { HiddenReason } from "./graph-view";
import type { MapNode } from "./research-map";

const useStyles = makeStyles({
  field: { width: ui.column.wide, minWidth: ui.column.readout, flexShrink: 1 },
});

const HIDDEN_BY: Readonly<Record<HiddenReason, string>> = {
  type: "type",
  state: "state",
  manual: "hand",
  scope: "focus",
};

/** Find a document of the map; choosing one shows, selects and centres it. */
export const GraphSearch = ({
  nodes,
  hidden,
  onSelect,
}: {
  nodes: readonly MapNode[];
  hidden: ReadonlyMap<string, readonly HiddenReason[]>;
  onSelect: (id: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const [query, setQuery] = useState("");
  const results = useMemo(() => searchResearchNodes(nodes, query), [nodes, query]);
  return (
    <Combobox
      aria-label="Find a document"
      placeholder="Find a document"
      appearance="underline"
      size="small"
      className={styles.field}
      freeform
      clearable
      value={query}
      selectedOptions={[]}
      onChange={(event) => setQuery(event.target.value)}
      onOptionSelect={(_, data) => {
        setQuery("");
        if (data.optionValue) onSelect(data.optionValue);
      }}
    >
      {results.map((node) => (
        <Option key={node.id} value={node.id} text={node.title}>
          <Text>{node.title}</Text>
          <Muted>
            {node.cls}
            {hidden.has(node.id) &&
              `, hidden by ${hidden
                .get(node.id)
                ?.map((reason) => HIDDEN_BY[reason])
                .join(" and ")}`}
          </Muted>
        </Option>
      ))}
      {results.length === 0 && (
        <Option disabled text="">
          No document matches
        </Option>
      )}
    </Combobox>
  );
};
