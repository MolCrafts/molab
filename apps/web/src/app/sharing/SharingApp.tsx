import {
  Button,
  Input,
  Label,
  makeStyles,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { DeleteRegular, FolderRegular, ShareRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type QueryFilters, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { sharingApi } from "@/api/sharing";
import type { Principal, PublishedRun, SharedProject } from "@/api/sharing-generated";
import { MetricGrid } from "@/app/components/entity/templates/MetricsTemplate";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { ProductMark } from "@/app/shell/ProductMark";
import { useConfirm } from "@/components/ConfirmDialog";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { CHART_SERIES_PALETTE, METRIC_ASPECT_RATIO } from "@/lib/chart-tokens";
import { formatDateTime } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { AssetSharingPanel } from "./AssetSharingPanel";
import { PublicationPage } from "./PublicationPage";
import { sharingList } from "./sharingStyles";

const useLayoutStyles = makeStyles({
  bar: {
    height: ui.row.large,
    display: "flex",
    alignItems: "center",
    paddingInline: tokens.spacingHorizontalM,
  },
  seriesChart: { aspectRatio: String(METRIC_ASPECT_RATIO) },
  p: {
    padding: tokens.spacingHorizontalXXL,
  },
  main: {
    "& a": { color: tokens.colorBrandForegroundLink, textDecorationLine: "none" },
    "& a:hover": { textDecorationLine: "underline" },
    minHeight: `calc(${ui.viewport.height} - ${ui.row.large})`,
    backgroundColor: tokens.colorNeutralBackground1,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  sharing: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalL,
    borderBottomColor: tokens.colorNeutralStroke2,
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalM,
  },
  link: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontWeight: tokens.fontWeightMedium,
  },
  icon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
  },
  sharedSessionLink: {
    color: tokens.colorNeutralForeground2,
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
  },
  caption: {
    marginLeft: "auto",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  details: {
    position: "relative",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  summary: {
    cursor: "pointer",
  },
  code: {
    position: "absolute",
    right: "0",
    zIndex: ui.layer.sticky,
    marginTop: tokens.spacingVerticalS,
    whiteSpace: "nowrap",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    backgroundColor: tokens.colorNeutralBackground1,
    padding: tokens.spacingHorizontalM,
  },
  content: {
    marginInline: "auto",
    maxWidth: ui.measure.canvas,
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalXXL,
    [ui.media.regular]: {
      paddingInline: tokens.spacingHorizontalXXL,
    },
  },
  text: {
    marginBlock: tokens.spacingVerticalL,
    color: tokens.colorNeutralForeground2,
  },
  row: {
    marginBlock: tokens.spacingVerticalM,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    padding: tokens.spacingHorizontalM,
  },
  sharedProjectsContent: {
    minWidth: "0",
    flex: "1",
  },
  sharedProjectsCaption: workbenchLayout.metadata,
  sharedProjectsText: {
    borderBlockColor: tokens.colorNeutralStroke2,
    borderBlockStyle: "solid",
    borderBlockWidth: ui.marker.hairline,
    paddingBlock: tokens.spacingVerticalXXXL,
    color: tokens.colorNeutralForeground2,
  },
  ul: sharingList,
  sharedProjectsLink: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalL,
    "&:focus-visible": {
      outlineStyle: "solid",
      outlineWidth: ui.marker.hairline,
      outlineColor: tokens.colorBrandBackground,
    },
  },
  sharedProjectsIcon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
    color: tokens.colorNeutralForeground2,
  },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: tokens.fontWeightMedium,
  },
  pagination: {
    marginTop: tokens.spacingVerticalM,
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  sharedProjectPageCaption: {
    marginBlock: tokens.spacingVerticalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  sharedProjectPageCaption2: {
    marginBottom: tokens.spacingVerticalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  sharedProjectPageP: {
    marginBottom: tokens.spacingVerticalM,
  },
  sharedProjectPageP2: {
    marginBlock: tokens.spacingVerticalL,
    whiteSpace: "pre-wrap",
  },
  publishedExperiments: {
    marginBlock: tokens.spacingVerticalXXL,
  },
  h2: {
    marginBottom: tokens.spacingVerticalM,
    fontWeight: tokens.fontWeightMedium,
  },
  li: {
    paddingBlock: tokens.spacingVerticalM,
  },
  publishedExperimentsText: {
    marginTop: tokens.spacingVerticalS,
    whiteSpace: "pre-wrap",
    color: tokens.colorNeutralForeground2,
  },
  publishedRunsText: {
    color: tokens.colorNeutralForeground2,
  },
  publishedRunRowRow: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  identifier: workbenchLayout.identifier,
  dl: {
    marginBlock: tokens.spacingVerticalM,
    ...workbenchLayout.propertyGrid,
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  publishedRunRowContent: {
    display: "contents",
  },
  dd: {
    margin: 0,
    overflowWrap: "break-word",
  },
  figure: {
    marginInline: 0,
    marginBlock: tokens.spacingVerticalL,
  },
  figcaption: {
    marginBottom: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  manageSharing: {
    marginTop: tokens.spacingVerticalXXXL,
    borderTopColor: tokens.colorNeutralStroke2,
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    paddingTop: tokens.spacingVerticalL,
  },
  form: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "flex-end",
    gap: tokens.spacingHorizontalM,
  },
  sharingMembersContent: {
    minWidth: ui.measure.narrow,
    flex: "1",
  },
  sharingMembersUl: { ...sharingList, marginBlock: tokens.spacingVerticalL },
  sharingMembersLi: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
  },
  detail: {
    flex: "1",
  },
  sharingMembersLi2: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
  },
  sharingMembersCaption: {
    flex: "1",
    wordBreak: "break-all",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
});

const LineChart = lazy(() =>
  import("@/plugins/molplot/MolplotLineChart").then((module) => ({
    default: module.MolplotLineChart,
  })),
);

export const isSharingPath = (pathname: string): boolean =>
  /^\/(?:shared|publish)(?:\/|$)/.test(pathname);

export function SharingApp(): JSX.Element {
  const styles = useLayoutStyles();
  return (
    <>
      <header className={styles.bar}>
        <ProductMark />
      </header>
      <SharingContent />
    </>
  );
}

function SharingContent(): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const session = useQuery({
    queryKey: ["sharing-session"],
    queryFn: ({ signal }) => sharingApi.me(signal),
    refetchInterval: 3000,
    retry: false,
    gcTime: 0,
  });
  const queryClient = useQueryClient();
  const principalId = session.data?.id;
  useEffect(() => {
    return () => {
      const protectedQueries: QueryFilters = {
        predicate: (query) =>
          query.queryKey[0] !== "sharing-session" &&
          (query.queryKey[0] !== "sharing" || query.queryKey[1] === principalId),
      };
      void queryClient.cancelQueries(protectedQueries);
      queryClient.removeQueries(protectedQueries);
      queryClient.getMutationCache().clear();
    };
  }, [principalId, queryClient]);
  useEffect(() => {
    if (session.isError) {
      const protectedQueries: QueryFilters = {
        predicate: (query) => query.queryKey[0] !== "sharing-session",
      };
      void queryClient.cancelQueries(protectedQueries);
      queryClient.removeQueries(protectedQueries);
      queryClient.getMutationCache().clear();
    }
  }, [session.isError, queryClient]);
  if (session.isPending)
    return (
      <p className={layoutStyles.p} role="status">
        Checking cluster identity…
      </p>
    );
  if (session.isError)
    return (
      <ErrorBar sentence="Could not verify your sharing identity." detail={session.error.message} />
    );
  return <SharedSession key={session.data.id} principal={session.data} />;
}

function SharedSession({ principal }: { principal: Principal }): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const location = useLocation();
  const projectId = /^\/shared\/projects\/([^/]+)$/.exec(location.pathname)?.[1];
  return (
    <main className={layoutStyles.main}>
      <nav aria-label="Sharing" className={layoutStyles.sharing}>
        <Link to="/shared" className={layoutStyles.link}>
          <ShareRegular className={layoutStyles.icon} aria-hidden />
          Shared with me
        </Link>
        <Link to="/publish" className={layoutStyles.sharedSessionLink}>
          Publish a project
        </Link>
        <a href="/projects" className={layoutStyles.sharedSessionLink}>
          My workspace
        </a>
        <span className={layoutStyles.caption}>{principal.display_name}</span>
        <details className={layoutStyles.details}>
          <summary className={layoutStyles.summary}>My sharing ID</summary>
          <code className={layoutStyles.code}>{principal.id}</code>
        </details>
      </nav>
      <div className={layoutStyles.content}>
        {location.pathname === "/publish" ? (
          <PublicationPage principal={principal} />
        ) : projectId ? (
          <SharedProjectPage key={projectId} principal={principal} projectId={projectId} />
        ) : (
          <SharedProjects principal={principal} />
        )}
      </div>
    </main>
  );
}

function SharingPagination({
  total,
  offset,
  onPage,
  children,
}: {
  total: number;
  offset: number;
  onPage: (next: number) => void;
  children?: React.ReactNode;
}) {
  const styles = useLayoutStyles();
  if (total <= 100) return null;
  return (
    <div className={styles.pagination}>
      <Button appearance="outline" disabled={offset === 0} onClick={() => onPage(offset - 100)}>
        Previous
      </Button>
      {children}
      <Button
        appearance="outline"
        disabled={offset + 100 >= total}
        onClick={() => onPage(offset + 100)}
      >
        Next
      </Button>
    </div>
  );
}

function SharedProjects({ principal }: { principal: Principal }): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const [offset, setOffset] = useState(0);
  const client = useQueryClient();
  const projects = useQuery({
    queryKey: ["sharing", principal.id, "projects", offset],
    queryFn: ({ signal }) => sharingApi.projects(offset, signal),
    refetchInterval: 3000,
    retry: false,
    gcTime: 0,
  });
  const invitations = useQuery({
    queryKey: ["sharing", principal.id, "invitations"],
    queryFn: ({ signal }) => sharingApi.invitations(signal),
    refetchInterval: 3000,
    retry: false,
    gcTime: 0,
  });
  const respond = useMutation({
    gcTime: 0,
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) => sharingApi.respond(id, accept),
    onSuccess: () => client.invalidateQueries({ queryKey: ["sharing", principal.id] }),
  });
  return (
    <>
      <PageHeader icon={ShareRegular} title="Shared projects" />
      <p className={layoutStyles.text}>
        Review experiments and published results from your collaborators.
      </p>
      {respond.isError && (
        <ErrorBar sentence="Could not update the invitation." detail={respond.error.message} />
      )}
      {invitations.isError ? (
        <ErrorBar sentence="Could not load invitations." detail={invitations.error.message} />
      ) : (
        invitations.data
          ?.filter((i) => i.status === "pending")
          .map((invitation) => (
            <div key={invitation.id} className={layoutStyles.row}>
              <div className={layoutStyles.sharedProjectsContent}>
                <p>
                  {invitation.project_name ?? "Project invitation"}
                  {invitation.owner_name ? ` · ${invitation.owner_name}` : ""}
                </p>
                <p className={layoutStyles.sharedProjectsCaption}>
                  Expires {formatDateTime(invitation.expires_at)}
                </p>
              </div>
              <Button
                disabled={
                  respond.isPending || new Date(invitation.expires_at).getTime() <= Date.now()
                }
                onClick={() => respond.mutate({ id: invitation.id, accept: true })}
              >
                Accept
              </Button>
              <Button
                disabled={respond.isPending}
                onClick={() => respond.mutate({ id: invitation.id, accept: false })}
                appearance="outline"
              >
                Decline
              </Button>
            </div>
          ))
      )}
      {projects.isError ? (
        <ErrorBar sentence="Could not load shared projects." detail={projects.error.message} />
      ) : projects.isPending ? (
        <p role="status">Loading shared projects…</p>
      ) : (
        <>
          {projects.data.items.length === 0 && (
            <p className={layoutStyles.sharedProjectsText}>
              No shared projects yet. Give a collaborator your sharing ID to receive an invitation.
            </p>
          )}
          <ul className={layoutStyles.ul}>
            {projects.data.items.map((project) => (
              <li key={project.id}>
                <Link
                  to={`/shared/projects/${project.id}`}
                  className={layoutStyles.sharedProjectsLink}
                >
                  <FolderRegular className={layoutStyles.sharedProjectsIcon} aria-hidden />
                  <div className={layoutStyles.sharedProjectsContent}>
                    <p className={layoutStyles.label}>
                      {project.project?.name ?? "Unpublished project"}
                    </p>
                    <p className={layoutStyles.sharedProjectsCaption}>
                      {project.owner_name} · {project.role}
                    </p>
                  </div>
                  <span className={layoutStyles.sharedProjectsCaption}>
                    {project.active ? formatDateTime(project.published_at) : "Publication stopped"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <SharingPagination total={projects.data.total} offset={offset} onPage={setOffset}>
            <span>{projects.data.total} projects</span>
          </SharingPagination>
        </>
      )}
    </>
  );
}

function SharedProjectPage({
  principal,
  projectId,
}: {
  principal: Principal;
  projectId: string;
}): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const navigate = useNavigate();
  const project = useQuery({
    queryKey: ["sharing", principal.id, "project", projectId],
    queryFn: ({ signal }) => sharingApi.project(projectId, signal),
    refetchInterval: 3000,
    retry: false,
    gcTime: 0,
  });
  const { confirm, dialog } = useConfirm();
  const leave = useMutation({
    gcTime: 0,
    mutationFn: () => sharingApi.remove(projectId, principal.id),
    onSuccess: () => navigate("/shared"),
  });
  if (project.isError)
    return (
      <ErrorBar sentence="Could not open the shared project." detail={project.error.message} />
    );
  if (project.isPending) return <p role="status">Loading published results…</p>;
  const data = project.data;
  return (
    <>
      <Link to="/shared" className={layoutStyles.sharedProjectsCaption}>
        ← Shared projects
      </Link>
      <PageHeader
        title={data.project?.name ?? "Unpublished project"}
        icon={FolderRegular}
        actions={
          data.role === "viewer" ? (
            <Button
              disabled={leave.isPending}
              onClick={async () => {
                if (
                  await confirm({
                    title: "Leave this project?",
                    description: "Ask the owner for another invitation to rejoin.",
                    confirmLabel: "Leave project",
                  })
                )
                  leave.mutate();
              }}
              appearance="outline"
            >
              Leave project
            </Button>
          ) : undefined
        }
      />
      <p className={layoutStyles.sharedProjectPageCaption}>
        {data.owner_name} · {data.role} · Published {formatDateTime(data.published_at)}
      </p>
      {(!data.source_seen_at || Date.now() - new Date(data.source_seen_at).getTime() > 60000) && (
        <p className={layoutStyles.sharedProjectPageCaption2}>
          Showing the last published version. The owner's service may be offline.
        </p>
      )}
      {!data.active && (
        <p className={layoutStyles.sharedProjectPageP} role="status">
          Publication stopped. Only you can view this saved version.
        </p>
      )}
      {data.project?.description && (
        <p className={layoutStyles.sharedProjectPageP2}>{data.project.description}</p>
      )}
      {leave.isError && (
        <ErrorBar sentence="Could not leave the project." detail={leave.error.message} />
      )}
      {data.version_id && (
        <>
          <PublishedExperiments
            key={`experiments:${data.version_id}`}
            principal={principal}
            project={data}
          />
          <PublishedRuns key={data.version_id} principal={principal} project={data} />
        </>
      )}
      <AssetSharingPanel principal={principal} project={data} />
      {data.role === "owner" && <SharingMembers principal={principal} project={data} />}
      {dialog}
    </>
  );
}

function PublishedExperiments({
  principal,
  project,
}: {
  principal: Principal;
  project: SharedProject;
}): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const [offset, setOffset] = useState(0);
  const experiments = useQuery({
    queryKey: ["sharing", principal.id, project.id, project.version_id, "experiments", offset],
    queryFn: ({ signal }) => sharingApi.experiments(project.id, offset, signal),
    retry: false,
    gcTime: 0,
  });
  if (experiments.isError)
    return (
      <ErrorBar sentence="Could not load shared experiments." detail={experiments.error.message} />
    );
  if (experiments.isPending) return <p role="status">Loading experiments…</p>;
  return (
    <section className={layoutStyles.publishedExperiments} aria-label="Published experiments">
      <h2 className={layoutStyles.h2}>Experiments · {experiments.data.total}</h2>
      <ul className={layoutStyles.ul}>
        {experiments.data.items.map((experiment) => (
          <li key={experiment.id} className={layoutStyles.li}>
            <p>{experiment.name}</p>
            {experiment.description && (
              <p className={layoutStyles.publishedExperimentsText}>{experiment.description}</p>
            )}
          </li>
        ))}
      </ul>
      <SharingPagination total={experiments.data.total} offset={offset} onPage={setOffset} />
    </section>
  );
}

function PublishedRuns({
  principal,
  project,
}: {
  principal: Principal;
  project: SharedProject;
}): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const [offset, setOffset] = useState(0);
  const runs = useQuery({
    queryKey: ["sharing", principal.id, project.id, project.version_id, "runs", offset],
    queryFn: ({ signal }) => sharingApi.runs(project.id, offset, signal),
    retry: false,
    gcTime: 0,
  });
  if (runs.isError)
    return <ErrorBar sentence="Could not load shared runs." detail={runs.error.message} />;
  if (runs.isPending) return <p role="status">Loading runs…</p>;
  return (
    <section aria-label="Published runs" className={layoutStyles.publishedExperiments}>
      <h2 className={layoutStyles.h2}>Runs · {runs.data.total}</h2>
      {runs.data.items.length === 0 && (
        <p className={layoutStyles.publishedRunsText}>The owner has not published any runs.</p>
      )}
      <div className={layoutStyles.ul}>
        {runs.data.items.map((run) => (
          <PublishedRunRow key={`${run.experiment_id}/${run.id}`} run={run} />
        ))}
      </div>
      <SharingPagination total={runs.data.total} offset={offset} onPage={setOffset} />
    </section>
  );
}

function PublishedRunRow({ run }: { run: PublishedRun }): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const [open, setOpen] = useState(false);
  return (
    <details
      className={layoutStyles.li}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className={layoutStyles.summary}>
        <span className={layoutStyles.publishedRunRowRow}>
          <StatusIcon status={run.status} />
          <span className={layoutStyles.identifier}>{run.name}</span>
        </span>
      </summary>
      {open && (
        <>
          <dl className={layoutStyles.dl}>
            {Object.entries(run.parameters ?? {}).map(([key, value]) => (
              <div className={layoutStyles.publishedRunRowContent} key={key}>
                <dt className={layoutStyles.publishedRunsText}>{key}</dt>
                <dd className={layoutStyles.dd}>{String(value)}</dd>
              </div>
            ))}
          </dl>
          <MetricGrid>
            {Object.entries(run.metrics ?? {}).map(([key, points]) => (
              <figure key={key} className={layoutStyles.figure}>
                <figcaption className={layoutStyles.figcaption}>
                  {key} · {points.length} {points.length === 1 ? "point" : "points"} · latest{" "}
                  {points.at(-1)?.value ?? "—"}
                </figcaption>
                {points.length > 0 && (
                  <Suspense fallback={<p role="status">Loading chart…</p>}>
                    <LineChart
                      key={`${key}:${points.length}:${points.at(-1)?.value}`}
                      config={{
                        series: [
                          {
                            id: key,
                            label: key,
                            color: CHART_SERIES_PALETTE[0],
                            initialPoints: points.map((point, index) => ({
                              x: point.step ?? index,
                              y: point.value,
                            })),
                          },
                        ],
                        xAxis: { label: "Step", type: "linear" },
                        yAxis: { label: key, type: "linear" },
                      }}
                      className={layoutStyles.seriesChart}
                    />
                  </Suspense>
                )}
              </figure>
            ))}
          </MetricGrid>
        </>
      )}
    </details>
  );
}

function SharingMembers({
  principal,
  project,
}: {
  principal: Principal;
  project: SharedProject;
}): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const [recipient, setRecipient] = useState("");
  const client = useQueryClient();
  const members = useQuery({
    queryKey: ["sharing", principal.id, project.id, "members"],
    queryFn: ({ signal }) => sharingApi.members(project.id, signal),
    refetchInterval: 3000,
    retry: false,
    gcTime: 0,
  });
  const action = useMutation({
    gcTime: 0,
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => client.invalidateQueries({ queryKey: ["sharing", principal.id] }),
  });
  const { confirm, dialog } = useConfirm();
  return (
    <section className={layoutStyles.manageSharing} aria-label="Manage sharing">
      <h2 className={layoutStyles.h2}>Manage sharing</h2>
      <form
        className={layoutStyles.form}
        onSubmit={(event) => {
          event.preventDefault();
          action.mutate(() => sharingApi.invite(project.id, recipient.trim()));
        }}
      >
        <div className={layoutStyles.sharingMembersContent}>
          <Label htmlFor="sharing-recipient">Recipient's sharing ID</Label>
          <Input
            appearance="underline"
            id="sharing-recipient"
            required
            value={recipient}
            onChange={(event) => setRecipient(event.target.value)}
            placeholder="Ask your collaborator for their ID"
          />
        </div>
        <Button type="submit" disabled={action.isPending || !recipient.trim()}>
          Invite viewer
        </Button>
      </form>
      {action.isError && (
        <ErrorBar sentence="Could not update project members." detail={action.error.message} />
      )}
      {members.isError ? (
        <ErrorBar sentence="Could not load project members." detail={members.error.message} />
      ) : (
        <ul className={layoutStyles.sharingMembersUl}>
          {members.data?.members.map((member) => (
            <li key={member.principal_id} className={layoutStyles.sharingMembersLi}>
              <span className={layoutStyles.detail}>{member.display_name} · Viewer</span>
              <Tooltip content="Remove" relationship="label">
                <Button
                  icon={<DeleteRegular />}
                  disabled={action.isPending}
                  onClick={() =>
                    action.mutate(() => sharingApi.remove(project.id, member.principal_id))
                  }
                  appearance="outline"
                />
              </Tooltip>
            </li>
          ))}
          {members.data?.invitations.map((invitation) => (
            <li key={invitation.id} className={layoutStyles.sharingMembersLi2}>
              <span className={layoutStyles.sharingMembersCaption}>
                Invitation to {invitation.recipient_id}
              </span>
              <Button
                disabled={action.isPending}
                onClick={() => action.mutate(() => sharingApi.revokeInvitation(invitation.id))}
                appearance="outline"
              >
                Cancel invitation
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button
        disabled={action.isPending || !project.active}
        onClick={async () => {
          if (
            await confirm({
              title: "Stop publishing this project?",
              description:
                "Viewers lose access. Publish again from your workspace to resume sharing.",
              confirmLabel: "Stop publishing",
              destructive: true,
            })
          )
            action.mutate(() => sharingApi.stop(project.id));
        }}
        appearance="outline"
      >
        Stop publishing
      </Button>
      {dialog}
    </section>
  );
}
