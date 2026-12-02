import { Badge, Button, mergeClasses, Subtitle2, Tooltip } from "@fluentui/react-components";
import { DismissRegular } from "@fluentui/react-icons";
import type { KnowledgeGraphResponse } from "@/api/generated/models/KnowledgeGraphResponse";
import { FailureMessage } from "@/components/FailureMessage";
import type { auditKnowledge } from "./knowledge-audit";
import { useResearchStyles } from "./researchStyles";

/** Original Tack floating inspector; each review opens the existing document. */
export function KnowledgeAudit({
  result,
  graph,
  onSelect,
  onClose,
  loading = false,
  errors = [],
  onRetry,
}: {
  result: ReturnType<typeof auditKnowledge>;
  graph: KnowledgeGraphResponse;
  onSelect: (path: string) => void;
  onClose: () => void;
  loading?: boolean;
  errors?: readonly { path: string; error: string }[];
  onRetry?: () => void;
}) {
  const mapStyles = useResearchStyles();

  const labels = new Map(graph.nodes.map((node) => [node.relPath, node.title || node.name]));
  const tones = { error: "danger", review: "warning", info: "informative" } as const;
  const severityLabels = { error: "Broken reference", review: "Review", info: "Not yet checked" };
  return (
    <section
      className={mergeClasses(mapStyles.card, mapStyles.panel, mapStyles.panelWide)}
      aria-label="Evidence audit"
    >
      <div className={mapStyles.row}>
        <Badge appearance="tint" color="informative">
          Evidence audit
        </Badge>
        <span className={mapStyles.grow} />
        <Tooltip content="Close evidence audit" relationship="label">
          <Button
            type="button"
            appearance="subtle"
            aria-label="Close evidence audit"
            onClick={onClose}
            icon={<DismissRegular />}
          />
        </Tooltip>
      </div>
      <h2 className={mapStyles.serif}>Check the evidence</h2>
      <p className={mapStyles.muted}>
        Review declared sources, counter-evidence and replaced conclusions. Verdicts stay as
        recorded.
      </p>
      <div className={mergeClasses(mapStyles.row, mapStyles.wrap)}>
        {(["error", "review", "info"] as const).map((severity) => (
          <Badge appearance="tint" key={severity} color={tones[severity]}>
            {result.issues.filter((issue) => issue.severity === severity).length}{" "}
            {severityLabels[severity].toLowerCase()}
          </Badge>
        ))}
      </div>
      {loading && (
        <p className={mapStyles.muted} role="status">
          Checking source records…
        </p>
      )}
      {errors.length > 0 && (
        <section className={mapStyles.section} aria-label="Sources not checked">
          <h3 className={mapStyles.eyebrow}>Sources not checked · {errors.length}</h3>
          {errors.map(({ path, error }) => (
            <div key={path}>
              <Button type="button" appearance="transparent" onClick={() => onSelect(path)}>
                {labels.get(path) ?? path} ›
              </Button>
              <FailureMessage title="Could not load the knowledge audit">{error}</FailureMessage>
            </div>
          ))}
          {onRetry && <Button onClick={onRetry}>Retry source checks</Button>}
        </section>
      )}
      {!loading &&
        errors.length === 0 &&
        result.uncheckedHypotheses.length === 0 &&
        result.issues.length === 0 && <p>No issues found in the checked relations.</p>}
      {result.issues.map((issue) => (
        <section className={mapStyles.section} key={issue.id} aria-label={issue.title}>
          <Badge appearance="tint" color={tones[issue.severity]}>
            {severityLabels[issue.severity]}
          </Badge>
          <Subtitle2 as="h3">{issue.title}</Subtitle2>
          <Button type="button" appearance="transparent" onClick={() => onSelect(issue.document)}>
            {labels.get(issue.document) ?? issue.document} ›
          </Button>
          <p>{issue.detail}</p>
          {issue.target && <p className={mapStyles.path}>{issue.target}</p>}
          {issue.related.map((path) => (
            <div className={mapStyles.kv} key={path}>
              <Button type="button" appearance="transparent" onClick={() => onSelect(path)}>
                {labels.get(path) ?? path} ›
              </Button>
            </div>
          ))}
          <Button onClick={() => onSelect(issue.document)}>Inspect document</Button>
        </section>
      ))}
      {result.uncheckedHypotheses.length > 0 && (
        <section className={mapStyles.section} aria-label="Hypotheses not yet checked">
          <h3 className={mapStyles.eyebrow}>
            Verdicts not yet checked · {result.uncheckedHypotheses.length}
          </h3>
          <p className={mapStyles.muted}>
            Load the hypotheses to compare their recorded verdicts with evidence.
          </p>
          {result.uncheckedHypotheses.map((path) => (
            <div className={mapStyles.kv} key={path}>
              <Button type="button" appearance="transparent" onClick={() => onSelect(path)}>
                {labels.get(path) ?? path} ›
              </Button>
            </div>
          ))}
        </section>
      )}
    </section>
  );
}
