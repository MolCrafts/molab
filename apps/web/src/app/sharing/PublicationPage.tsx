import {
  Button,
  Checkbox,
  Field,
  Input,
  makeStyles,
  Select,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { sharingApi } from "@/api/sharing";
import type { Principal, PublicationSelection } from "@/api/sharing-generated";
import { PageHeader } from "@/components/layout/PageHeader";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  text: {
    marginBlock: tokens.spacingVerticalL,
    color: tokens.colorNeutralForeground2,
  },
  fieldset: {
    border: 0,
    padding: 0,
    margin: 0,
    minWidth: 0,
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalL,
    },
  },
  publicationPageFieldset: {
    border: 0,
    margin: 0,
    padding: 0,
    "& > :not(:last-child)": {
      borderBottomColor: tokens.colorNeutralStroke2,
      borderBottomStyle: "solid",
      borderBottomWidth: ui.marker.hairline,
    },
    borderBlockColor: tokens.colorNeutralStroke2,
    borderBlockStyle: "solid",
    borderBlockWidth: ui.marker.hairline,
  },
  legend: {
    paddingBottom: tokens.spacingVerticalS,
    fontWeight: tokens.fontWeightMedium,
  },
  content: {
    paddingBlock: tokens.spacingVerticalM,
  },
  label: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  publicationPageContent: {
    marginLeft: tokens.spacingHorizontalXXL,
    marginTop: tokens.spacingVerticalS,
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalS,
    },
  },
  publicationPageLabel: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  detail: {
    wordBreak: "break-all",
  },
  publicationPageLegend: {
    marginBottom: tokens.spacingVerticalS,
    fontWeight: tokens.fontWeightMedium,
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalL,
  },
  caption: {
    marginTop: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  p: {
    marginTop: tokens.spacingVerticalL,
  },
  publicationPreview: {
    marginTop: tokens.spacingVerticalXXL,
    borderTopColor: tokens.colorNeutralStroke2,
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    paddingTop: tokens.spacingVerticalL,
  },
  h2: {
    fontWeight: tokens.fontWeightMedium,
  },
  publicationPageText: {
    marginBlock: tokens.spacingVerticalS,
    color: tokens.colorNeutralForeground2,
  },
  details: {
    marginBlock: tokens.spacingVerticalL,
  },
  summary: {
    cursor: "pointer",
  },
  pre: {
    marginTop: tokens.spacingVerticalM,
    maxHeight: ui.measure.form,
    overflow: "auto",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    backgroundColor: tokens.colorNeutralBackground3,
    padding: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  link: {
    color: tokens.colorBrandForegroundLink,
  },
});

export function PublicationPage({ principal }: { principal: Principal }): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const inventory = useQuery({
    queryKey: ["sharing", principal.id, "worker-inventory"],
    queryFn: ({ signal }) => sharingApi.inventory(signal),
    retry: false,
    gcTime: 0,
  });
  const [selection, setSelection] = useState<PublicationSelection>({ project_id: "" });
  const review = useMutation({
    gcTime: 0,
    mutationFn: async (chosen: PublicationSelection) => ({
      selection: chosen,
      ...(await sharingApi.preview(chosen)),
    }),
  });
  const publish = useMutation({
    gcTime: 0,
    mutationFn: ({ chosen, digest }: { chosen: PublicationSelection; digest: string }) =>
      sharingApi.publish(chosen, digest),
  });
  const project = inventory.data?.find((p) => p.id === selection.project_id);
  const approved = review.data?.selection === selection ? review.data : null;
  const parameterKeys = [
    ...new Set(project?.experiments.flatMap((e) => e.runs.flatMap((r) => r.parameter_keys)) ?? []),
  ];
  const toggle = (values: string[] | undefined, value: string, checked: boolean): string[] =>
    checked ? [...(values ?? []), value] : (values ?? []).filter((item) => item !== value);

  return (
    <>
      <PageHeader title="Publish project results" />
      <p className={layoutStyles.text}>
        Choose the experiments, runs and values your collaborators can see. Review the exact data
        before publishing.
      </p>
      {inventory.isError ? (
        <ErrorBar
          sentence="Could not connect to your workspace."
          explanation="Open this page through your cluster’s MolAb entry point."
          detail={inventory.error.message}
        />
      ) : inventory.isPending ? (
        <p role="status">Loading your projects…</p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            publish.reset();
            review.mutate(selection);
          }}
        >
          <fieldset disabled={publish.isPending} className={layoutStyles.fieldset}>
            <Field label="Project" required>
              <Select
                appearance="underline"
                required
                value={selection.project_id}
                onChange={(event) => {
                  setSelection({ project_id: event.target.value });
                  publish.reset();
                }}
              >
                <option value="">Choose a project</option>
                {inventory.data.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            {project && (
              <>
                <fieldset className={layoutStyles.publicationPageFieldset}>
                  <legend className={layoutStyles.legend}>Experiments and runs</legend>
                  {project.experiments.map((experiment) => (
                    <div key={experiment.id} className={layoutStyles.content}>
                      <div className={layoutStyles.label}>
                        <Checkbox
                          label={{ children: <>{experiment.name}</> }}
                          checked={selection.experiment_ids?.includes(experiment.id) ?? false}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setSelection({
                              ...selection,
                              experiment_ids: toggle(
                                selection.experiment_ids,
                                experiment.id,
                                checked,
                              ),
                              run_refs: checked
                                ? selection.run_refs
                                : selection.run_refs?.filter(
                                    (ref) => !experiment.runs.some((r) => r.ref === ref),
                                  ),
                            });
                          }}
                        />
                      </div>
                      {selection.experiment_ids?.includes(experiment.id) && (
                        <div className={layoutStyles.publicationPageContent}>
                          {experiment.runs.map((run) => (
                            <div key={run.ref} className={layoutStyles.publicationPageLabel}>
                              <Checkbox
                                label={{
                                  children: (
                                    <>
                                      <span className={layoutStyles.detail}>{run.name}</span>
                                    </>
                                  ),
                                }}
                                checked={selection.run_refs?.includes(run.ref) ?? false}
                                onChange={(event) =>
                                  setSelection({
                                    ...selection,
                                    run_refs: toggle(
                                      selection.run_refs,
                                      run.ref,
                                      event.target.checked,
                                    ),
                                  })
                                }
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </fieldset>
                <fieldset className={layoutStyles.fieldset}>
                  <legend className={layoutStyles.publicationPageLegend}>
                    Parameters to include
                  </legend>
                  <div className={layoutStyles.row}>
                    {parameterKeys.map((key) => (
                      <div key={key} className={layoutStyles.label}>
                        <Checkbox
                          label={{ children: <>{key}</> }}
                          checked={selection.parameter_keys?.includes(key) ?? false}
                          onChange={(event) =>
                            setSelection({
                              ...selection,
                              parameter_keys: toggle(
                                selection.parameter_keys,
                                key,
                                event.target.checked,
                              ),
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                </fieldset>
                <Field
                  label="Numeric metric names, separated by commas"
                  hint="Only these recorded numeric series will be included, up to 2,000 points each."
                >
                  <Input
                    appearance="underline"
                    key={project.id}
                    id="publication-metrics"
                    defaultValue=""
                    onChange={(event) =>
                      setSelection({
                        ...selection,
                        metric_keys: event.target.value
                          .split(",")
                          .map((key) => key.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="For example: energy, temperature"
                  />
                </Field>
                <div className={layoutStyles.label}>
                  <Checkbox
                    label={{ children: <>Include project and experiment descriptions</> }}
                    checked={selection.include_descriptions ?? false}
                    onChange={(event) =>
                      setSelection({ ...selection, include_descriptions: event.target.checked })
                    }
                  />
                </div>
              </>
            )}
            <Button type="submit" disabled={!project || review.isPending}>
              Preview shared data
            </Button>
          </fieldset>
        </form>
      )}
      {review.isError && (
        <ErrorBar sentence="Could not preview publication." detail={review.error.message} />
      )}
      {approved && (
        <section aria-label="Publication preview" className={layoutStyles.publicationPreview}>
          <h2 className={layoutStyles.h2}>Review: {approved.preview.project.name}</h2>
          <p className={layoutStyles.publicationPageText}>
            {approved.preview.experiments.length} experiments · {approved.preview.runs.length} runs.
            New runs and metrics will require another review.
          </p>
          <details className={layoutStyles.details}>
            <summary className={layoutStyles.summary}>
              Review all values that will be shared
            </summary>
            <pre className={layoutStyles.pre}>{JSON.stringify(approved.preview, null, 2)}</pre>
          </details>
          <Button
            disabled={publish.isPending}
            onClick={() => publish.mutate({ chosen: approved.selection, digest: approved.digest })}
          >
            Publish reviewed data
          </Button>
        </section>
      )}
      {publish.isError && (
        <ErrorBar sentence="Could not publish project results." detail={publish.error.message} />
      )}
      {publish.isSuccess && (
        <p role="status" className={layoutStyles.p}>
          Published.{" "}
          <Link className={layoutStyles.link} to={`/shared/projects/${publish.data.project_id}`}>
            Invite collaborators
          </Link>
        </p>
      )}
    </>
  );
}
