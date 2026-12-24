import { HttpResponse, http } from "msw";
import type { PublicationSelection } from "@/api/sharing-generated";
import { getExperimentsByProject, getProject, getRunsByExperiment } from "../db";

const api = "/api/sharing";
const projectRoute = `${api}/projects/:id`;
const principal = {
  id: "mock-owner",
  issuer: "mock",
  subject: "review",
  display_name: "Alex Chen",
};
const page = <T>(items: T[]) =>
  HttpResponse.json({ items, total: items.length, version_id: share.version_id });
const empty = () => new HttpResponse(null, { status: 204 });
const missing = () => HttpResponse.json({ detail: "Unknown share" }, { status: 404 });
const now = new Date().toISOString();
const source = getProject("nve-drift");
if (!source) throw Error("Missing NVE Drift example");
const inventory = {
  id: source.id,
  name: source.name,
  experiments: getExperimentsByProject(source.id).map((e) => ({
    id: e.id,
    name: e.name,
    runs: getRunsByExperiment(e.id).map((r) => ({
      ref: r.ref,
      name: r.name,
      parameter_keys: Object.keys(r.parameters ?? {}),
    })),
  })),
};

function preview(selection: PublicationSelection) {
  const experiments = getExperimentsByProject(inventory.id).filter((e) =>
    selection.experiment_ids?.includes(e.id),
  );
  return {
    workspace_id: "mock-workspace",
    project: {
      id: inventory.id,
      name: inventory.name,
      description: selection.include_descriptions ? source?.description : undefined,
    },
    experiments: experiments.map((e) => ({
      id: e.id,
      name: e.name,
      description: selection.include_descriptions ? e.description : undefined,
    })),
    runs: experiments.flatMap((e) =>
      getRunsByExperiment(e.id)
        .filter((r) => r.ref && selection.run_refs?.includes(r.ref))
        .map((r) => ({
          id: r.id,
          experiment_id: e.id,
          name: r.name,
          status: r.status,
          parameters: Object.fromEntries(
            Object.entries(r.parameters ?? {}).filter(([key]) =>
              selection.parameter_keys?.includes(key),
            ),
          ),
          metrics: Object.fromEntries(
            Object.entries(r.results ?? {})
              .filter(
                ([key, value]) => selection.metric_keys?.includes(key) && typeof value === "number",
              )
              .map(([key, value]) => [key, [{ value }]]),
          ),
        })),
    ),
  };
}
let published = preview({
  project_id: inventory.id,
  experiment_ids: ["exp-nve"],
  run_refs: getRunsByExperiment("exp-nve")
    .slice(0, 4)
    .map((r) => r.ref ?? ""),
  parameter_keys: ["driver", "timestep_fs"],
  metric_keys: ["energy_drift"],
  include_descriptions: true,
});
const share = {
  id: inventory.id,
  project: published.project,
  owner_id: principal.id,
  owner_name: principal.display_name,
  role: "owner",
  active: true,
  version_id: "mock-version",
  published_at: now,
  source_seen_at: now,
};
let members = [
  {
    project_id: share.id,
    principal_id: "mock-viewer",
    display_name: "Sam Rivera",
    role: "viewer",
    created_at: now,
    revoked_at: null,
  },
];
let invitations: Array<{
  id: string;
  recipient_id: string;
  project_id: string;
  created_by: string;
  status: string;
  created_at: string;
  expires_at: string;
}> = [];
let review: { selection: string; digest: string; preview: ReturnType<typeof preview> } | undefined;
export const sharingHandlers = [
  http.get(`${api}/me`, () => HttpResponse.json(principal)),
  http.get(`${api}/projects`, () => page([share])),
  http.get(projectRoute, ({ params }) =>
    params.id === share.id ? HttpResponse.json(share) : missing(),
  ),
  http.get(`${projectRoute}/experiments`, () => page(published.experiments)),
  http.get(`${projectRoute}/runs`, () => page(published.runs)),
  http.get(`${projectRoute}/assets`, () => page([])),
  http.get(`${api}/worker/assets/capabilities`, () => HttpResponse.json({ enabled: false })),
  http.get(`${api}/invitations`, () => HttpResponse.json([])),
  http.get(`${projectRoute}/members`, () => HttpResponse.json({ members, invitations })),
  http.post(`${projectRoute}/invitations`, async ({ request }) => {
    const { recipient_id } = (await request.json()) as { recipient_id: string };
    const invitation = {
      id: crypto.randomUUID(),
      recipient_id,
      project_id: share.id,
      created_by: principal.id,
      status: "pending",
      created_at: now,
      expires_at: new Date(Date.now() + 86400000).toISOString(),
    };
    invitations.push(invitation);
    return HttpResponse.json(invitation);
  }),
  http.delete(`${api}/invitations/:id`, ({ params }) => {
    invitations = invitations.filter((i) => i.id !== params.id);
    return empty();
  }),
  http.delete(`${projectRoute}/members/:idToRemove`, ({ params }) => {
    members = members.filter((m) => m.principal_id !== params.idToRemove);
    return empty();
  }),
  http.delete(`${projectRoute}/publication`, () => {
    share.active = false;
    return empty();
  }),
  http.get(`${api}/worker/inventory`, () => HttpResponse.json([inventory])),
  http.post(`${api}/worker/preview`, async ({ request }) => {
    const selection = (await request.json()) as PublicationSelection;
    if (selection.project_id !== inventory.id) return missing();
    review = {
      selection: JSON.stringify(selection),
      digest: crypto.randomUUID(),
      preview: preview(selection),
    };
    return HttpResponse.json({ preview: review.preview, digest: review.digest });
  }),
  http.post(`${api}/worker/publish`, async ({ request }) => {
    const body = (await request.json()) as {
      selection: PublicationSelection;
      preview_digest: string;
    };
    if (
      !review ||
      review.digest !== body.preview_digest ||
      review.selection !== JSON.stringify(body.selection)
    )
      return HttpResponse.json({ detail: "Review the current selection." }, { status: 409 });
    published = review.preview;
    review = undefined;
    Object.assign(share, {
      project: published.project,
      version_id: crypto.randomUUID(),
      published_at: new Date().toISOString(),
      active: true,
    });
    return HttpResponse.json({ project_id: share.id, version_id: share.version_id });
  }),
];
