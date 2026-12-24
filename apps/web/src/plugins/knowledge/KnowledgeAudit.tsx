import { Badge, Button, Link, makeStyles, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import type { JSX } from "react";
import type { KnowledgeGraphResponse } from "@/api/generated/models/KnowledgeGraphResponse";
import { DetailPane, Muted, PaneSection } from "@/app/components/entity/view";
import { ui } from "@/lib/ui-tokens";
import type { auditKnowledge } from "./knowledge-audit";

const SEVERITY = {
  error: { color: "danger", label: "Broken reference" },
  review: { color: "warning", label: "Review" },
  info: { color: "informative", label: "Not yet checked" },
} as const;

const useStyles = makeStyles({
  body: { display: "grid", rowGap: tokens.spacingVerticalM, alignContent: "start" },
  list: {
    display: "grid",
    rowGap: tokens.spacingVerticalM,
    listStyleType: "none",
    margin: 0,
    padding: 0,
  },
  issue: { display: "grid", rowGap: tokens.spacingVerticalXXS, justifyItems: "start" },
  line: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
  },
  path: { overflowWrap: "anywhere" },
});

/** The evidence check under the map: each line leads to the document it is about. */
export function KnowledgeAudit({
  result,
  graph,
  onSelect,
  onClose,
  loading,
  errors,
  onRetry,
}: {
  result: ReturnType<typeof auditKnowledge>;
  graph: KnowledgeGraphResponse;
  onSelect: (path: string) => void;
  onClose: () => void;
  loading: boolean;
  errors: readonly { path: string; error: string }[];
  onRetry: () => void;
}): JSX.Element {
  const styles = useStyles();
  const titles = new Map(graph.nodes.map((node) => [node.relPath, node.title || node.name]));
  const document = (path: string): JSX.Element => (
    <Link as="button" key={path} onClick={() => onSelect(path)}>
      {titles.get(path) ?? path}
    </Link>
  );
  const clean =
    !loading &&
    errors.length === 0 &&
    result.uncheckedHypotheses.length === 0 &&
    result.issues.length === 0;
  return (
    <DetailPane
      title="Evidence check"
      aside={loading && <Muted>Checking source records…</Muted>}
      onClose={onClose}
      height={ui.bottomPane.short}
    >
      <div className={styles.body}>
        {clean && <span>No issues found in the declared links.</span>}
        {errors.length > 0 && (
          <PaneSection
            title="Sources not checked"
            controls={
              <Button size="small" onClick={onRetry}>
                Retry
              </Button>
            }
          >
            {errors.map(({ path, error }) => (
              <div key={path}>
                {document(path)}
                <ErrorBar sentence="Could not read the document." detail={error} />
              </div>
            ))}
          </PaneSection>
        )}
        {result.issues.length > 0 && (
          <ul className={styles.list}>
            {result.issues.map((issue) => (
              <li key={issue.id} className={styles.issue}>
                <span className={styles.line}>
                  <Badge appearance="tint" color={SEVERITY[issue.severity].color}>
                    {SEVERITY[issue.severity].label}
                  </Badge>
                  {document(issue.document)}
                  <span>{issue.title}</span>
                </span>
                <Muted>{issue.detail}</Muted>
                {issue.target && <Muted className={styles.path}>{issue.target}</Muted>}
                <span className={styles.line}>{issue.related.map(document)}</span>
              </li>
            ))}
          </ul>
        )}
        {result.uncheckedHypotheses.length > 0 && (
          <PaneSection title="Verdicts not yet checked">
            <span className={styles.line}>{result.uncheckedHypotheses.map(document)}</span>
          </PaneSection>
        )}
      </div>
    </DetailPane>
  );
}
