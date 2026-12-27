import { Button, Field, Input, makeStyles, Select, tokens } from "@fluentui/react-components";
import { DeleteRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useId, useState } from "react";
import { ApiError } from "@/api/generated/core/ApiError";
import { type DocRelationUpdate, type EmbedRole, knowledgeApi } from "@/api/knowledge";
import { IconAction, Muted } from "@/app/components/entity/view";
import { ui } from "@/lib/ui-tokens";
import { knowledgeKeys, knowledgeListQueryOptions } from "./queries";

const roles: { value: EmbedRole; label: string }[] = [
  { value: "derived_from", label: "Derived from" },
  { value: "cites", label: "Cites" },
  { value: "supports", label: "Supports" },
  { value: "contradicts", label: "Contradicts" },
  { value: "references", label: "References" },
];

/** What a link to a web page can be. */
const WEB_ROLES: readonly EmbedRole[] = ["cites", "derived_from", "references"];

const useStyles = makeStyles({
  editor: { display: "grid", rowGap: tokens.spacingVerticalM, justifyItems: "start" },
  rows: {
    display: "grid",
    gridTemplateColumns: `${ui.column.detail} minmax(0, 1fr) auto`,
    columnGap: tokens.spacingHorizontalM,
    alignItems: "center",
    width: "100%",
    maxWidth: ui.measure.document,
  },
  title: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  form: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "end",
    columnGap: tokens.spacingHorizontalM,
  },
});

/** Inline authoring writes the source document; the graph is always derived. */
export function KnowledgeRelationEditor({
  path,
  readOnly = false,
}: {
  path: string;
  readOnly?: boolean;
}) {
  const styles = useStyles();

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
  });
  const documents = useQuery(knowledgeListQueryOptions());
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
    ? roles.filter((option) => WEB_ROLES.includes(option.value))
    : roles;

  return (
    <section className={styles.editor} aria-label="Edit document relations">
      {readOnly && <Muted>This workspace is read-only.</Muted>}
      {relations.isLoading && <Muted>Loading relations…</Muted>}
      {relations.error && (
        <ErrorBar
          sentence="Could not load relations."
          detail={
            relations.error instanceof Error
              ? relations.error.message
              : "The document relations are unavailable."
          }
        />
      )}
      <div className={styles.rows}>
        {relations.data?.relations.map((link) => {
          const name = link.label || link.target;
          return (
            <Fragment key={link.id}>
              <Select
                size="small"
                appearance="underline"
                value={link.role}
                disabled={disabled}
                aria-label={`Relation type for ${name}`}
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
                  .filter((option) => link.kind !== "external" || WEB_ROLES.includes(option.value))
                  .map((option) => (
                    <option value={option.value} key={option.value}>
                      {option.label}
                    </option>
                  ))}
              </Select>
              <span className={styles.title} title={link.target}>
                {name}
              </span>
              <IconAction
                label={`Remove relation to ${name}`}
                icon={DeleteRegular}
                disabled={disabled}
                onClick={() =>
                  mutation.mutate({
                    action: "remove",
                    id: link.id,
                    ifMatch: relations.data.digest,
                  })
                }
              />
            </Fragment>
          );
        })}
      </div>
      {!readOnly && (
        <form
          className={styles.form}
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
          <Field size="small" label="Relation">
            <Select
              size="small"
              appearance="underline"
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
          <Field size="small" label="Target">
            <Input
              size="small"
              appearance="underline"
              list={listId}
              value={target}
              disabled={disabled}
              placeholder="Document, molab: reference or https://…"
              onChange={(event) => {
                setTarget(event.target.value);
                if (event.target.value.startsWith("http") && !WEB_ROLES.includes(role))
                  setRole("references");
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
          <Field size="small" label="Label (optional)">
            <Input
              size="small"
              appearance="underline"
              value={text}
              disabled={disabled}
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
          <Button size="small" type="submit" disabled={disabled || !target.trim()}>
            Add relation
          </Button>
        </form>
      )}
      <span role="status">
        {(mutation.isPending || notice) && (
          <Muted>{mutation.isPending ? "Saving relation…" : notice}</Muted>
        )}
      </span>
      {failure && <ErrorBar sentence="Could not save the relation." detail={failure} />}
      {conflict && (
        <Button
          size="small"
          onClick={async () => {
            const result = await relations.refetch();
            if (!result.error) mutation.reset();
          }}
        >
          Reload relations
        </Button>
      )}
    </section>
  );
}
