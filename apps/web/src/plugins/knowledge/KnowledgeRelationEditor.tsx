import { Button, Field, Input, mergeClasses, Select, Tooltip } from "@fluentui/react-components";
import { DeleteRegular } from "@fluentui/react-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { ApiError } from "@/api/generated/core/ApiError";
import { type DocRelationUpdate, type EmbedRole, knowledgeApi } from "@/api/knowledge";
import { FailureMessage } from "@/components/FailureMessage";
import { knowledgeKeys, knowledgeListQueryOptions } from "./queries";
import { useResearchStyles } from "./researchStyles";

const roles: { value: EmbedRole; label: string }[] = [
  { value: "derived_from", label: "Derived from" },
  { value: "cites", label: "Cites" },
  { value: "supports", label: "Supports" },
  { value: "contradicts", label: "Contradicts" },
  { value: "references", label: "References" },
];

/** Inline authoring writes the source document; the graph is always derived. */
export function KnowledgeRelationEditor({
  path,
  readOnly = false,
}: {
  path: string;
  readOnly?: boolean;
}) {
  const mapStyles = useResearchStyles();

  const [expanded, setExpanded] = useState(false);
  const [target, setTarget] = useState("");
  const [role, setRole] = useState<EmbedRole>("references");
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const listId = useId();
  const queryClient = useQueryClient();
  const queryKey = [...knowledgeKeys.all, "relations", path];
  const relations = useQuery({
    queryKey,
    queryFn: () => knowledgeApi.getDocRelations(path),
    enabled: expanded,
  });
  const documents = useQuery({ ...knowledgeListQueryOptions(), enabled: expanded });
  const mutation = useMutation({
    mutationFn: (update: DocRelationUpdate) => knowledgeApi.updateDocRelation(path, update),
    onSuccess: async (data, update) => {
      queryClient.setQueryData(queryKey, data);
      if (update.action === "add") {
        setTarget("");
        setText("");
      }
      setNotice("Saved to document.");
      await queryClient.invalidateQueries({ queryKey: knowledgeKeys.all });
    },
    onError: () => setNotice(""),
  });
  const conflict = mutation.error instanceof ApiError && mutation.error.status === 409;
  const apiDetail =
    mutation.error instanceof ApiError && typeof mutation.error.body?.detail === "string"
      ? mutation.error.body.detail
      : "";
  const failure = conflict
    ? "This document changed. Reload its relations before editing again."
    : apiDetail || (mutation.error instanceof Error ? mutation.error.message : "");
  const disabled = readOnly || mutation.isPending || !relations.data || conflict;
  const webTarget = target.trim().startsWith("http://") || target.trim().startsWith("https://");
  const availableRoles = webTarget
    ? roles.filter((option) => ["cites", "derived_from", "references"].includes(option.value))
    : roles;

  return (
    <section
      className={mergeClasses(mapStyles.section, mapStyles.relationEditor)}
      aria-label="Edit document relations"
    >
      <Button
        appearance="transparent"
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? "Close relation editor" : "Edit relations"}
      </Button>
      {expanded && (
        <>
          <p className={mapStyles.hint}>
            Relations are links in this document. Inline text stays when a link is removed.
          </p>
          {readOnly && <p className={mapStyles.hint}>This workspace is read-only.</p>}
          {relations.isLoading && <p className={mapStyles.muted}>Loading relations…</p>}
          {relations.error && (
            <FailureMessage title="Could not load relations">
              {relations.error instanceof Error
                ? relations.error.message
                : "The document relations are unavailable."}
            </FailureMessage>
          )}
          {relations.data?.relations.map((link) => (
            <div className={mapStyles.relationRow} key={link.id}>
              <div>
                <strong>{link.label || link.target}</strong>
                <p className={mapStyles.path}>{link.target}</p>
              </div>
              <div className={mergeClasses(mapStyles.row, mapStyles.wrap)}>
                <Select
                  appearance="underline"
                  className={mapStyles.relationInput}
                  value={link.role}
                  disabled={disabled}
                  aria-label={`Relation type for ${link.label || link.target}`}
                  onChange={(event) =>
                    mutation.mutate({
                      action: "replace",
                      id: link.id,
                      role: event.target.value as EmbedRole,
                      ifMatch: relations.data.digest,
                    })
                  }
                >
                  {roles
                    .filter(
                      (option) =>
                        link.kind !== "external" ||
                        ["cites", "derived_from", "references"].includes(option.value),
                    )
                    .map((option) => (
                      <option value={option.value} key={option.value}>
                        {option.label}
                      </option>
                    ))}
                </Select>
                <Tooltip
                  content={`Remove relation to ${link.label || link.target}`}
                  relationship="label"
                >
                  <Button
                    icon={<DeleteRegular />}
                    type="button"
                    appearance="transparent"
                    className={mapStyles.red}
                    disabled={disabled}
                    aria-label={`Remove relation to ${link.label || link.target}`}
                    onClick={() =>
                      mutation.mutate({
                        action: "remove",
                        id: link.id,
                        ifMatch: relations.data.digest,
                      })
                    }
                  />
                </Tooltip>
              </div>
            </div>
          ))}
          {relations.data?.relations.length === 0 && (
            <p className={mapStyles.muted}>No outgoing relations.</p>
          )}
          {!readOnly && (
            <form
              className={mapStyles.relationFields}
              onSubmit={(event) => {
                event.preventDefault();
                if (!relations.data || !target.trim() || disabled) return;
                mutation.mutate({
                  action: "add",
                  target: target.trim(),
                  role,
                  ...(text.trim() ? { text: text.trim() } : {}),
                  ifMatch: relations.data.digest,
                });
              }}
            >
              <Field label={<>Target</>}>
                <Input
                  appearance="underline"
                  className={mapStyles.relationInput}
                  list={listId}
                  value={target}
                  disabled={disabled}
                  placeholder="Document, molab: reference or https://…"
                  required
                  onChange={(event) => {
                    setTarget(event.target.value);
                    if (
                      event.target.value.startsWith("http") &&
                      !["cites", "derived_from", "references"].includes(role)
                    ) {
                      setRole("references");
                    }
                  }}
                />
              </Field>
              <datalist id={listId}>
                {documents.data?.notes
                  .filter((note) => note.relPath !== path)
                  .map((note) => (
                    <option key={note.relPath} value={note.relPath}>
                      {note.title || note.name}
                    </option>
                  ))}
              </datalist>
              <Field label={<>Relation</>}>
                <Select
                  appearance="underline"
                  className={mapStyles.relationInput}
                  value={role}
                  disabled={disabled}
                  onChange={(event) => setRole(event.target.value as EmbedRole)}
                >
                  {availableRoles.map((option) => (
                    <option value={option.value} key={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label={
                  <>
                    Label <span className={mapStyles.muted}>(optional)</span>
                  </>
                }
              >
                <Input
                  appearance="underline"
                  className={mapStyles.relationInput}
                  value={text}
                  disabled={disabled}
                  onChange={(event) => setText(event.target.value)}
                />
              </Field>
              <Button type="submit" disabled={disabled || !target.trim()}>
                Add relation
              </Button>
            </form>
          )}
          {mutation.isPending && (
            <p className={mapStyles.hint} role="status">
              Saving relation…
            </p>
          )}
          {notice && (
            <p className={mapStyles.hint} role="status">
              {notice}
            </p>
          )}
          {failure && (
            <FailureMessage title="Could not save the relation">{failure}</FailureMessage>
          )}
          {conflict && (
            <Button
              type="button"
              onClick={async () => {
                const result = await relations.refetch();
                if (!result.error) mutation.reset();
              }}
            >
              Reload relations
            </Button>
          )}
        </>
      )}
    </section>
  );
}
