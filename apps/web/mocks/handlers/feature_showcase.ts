/**
 * Cross-feature fixtures for `npm run dev:web` (leaf `npm run dev`).
 *
 * Domain handlers own entity CRUD. This file fills the small read models that
 * span domains (knowledge, cache and workspaces),
 * so every navigation destination can be exercised without a Python server.
 */

import { strToU8, zipSync } from "fflate";
import { HttpResponse, http } from "msw";
import type { EntityCard } from "@/api/generated/models/EntityCard";
import { deleteFile, getAsset, getExperiment, getFile, getProject, getRun, writeFile } from "../db";
import { lineageLinks, lineageNotes } from "../db/knowledge-lineage";
import { planning } from "../db/planning";
import { showcaseHistoryHandlers } from "./knowledge-history";
import { showcaseKnowledgeEdges, showcaseNarrative } from "./knowledge-links";
import { createKnowledgeRelationHandlers } from "./knowledge-relations";
import { workspaceRoute } from "./workspaceRoute";

interface ShowcaseNote {
  cls?: string;
  name: string;
  relPath: string;
  hostPath: string;
  excerpt: string;
  status: string;
  tags: string[];
  body: string;
  links: string[];
  fields?: Record<string, unknown>;
}

const documentSlug = (name: string): string => {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || name;
};

const documentRelPath = (hostPath: string, name: string): string => {
  const file = `${documentSlug(name)}.md`;
  return hostPath === "" ? `knowledges/${file}` : `${hostPath}/knowledges/${file}`;
};

const notes = new Map<string, ShowcaseNote>(
  [
    {
      name: "AlphaFold benchmark findings",
      relPath: "knowledges/alphafold-benchmark.md",
      hostPath: "",
      excerpt: "The bf16 baseline converged fastest while preserving mean pLDDT.",
      status: "published",
      tags: ["protein-folding", "benchmark"],
      body: [
        "# AlphaFold benchmark findings",
        "",
        "The `bf16` baseline converged fastest while preserving mean pLDDT.",
        "",
        "| run | batch | pLDDT | status |",
        "| --- | ---: | ---: | --- |",
        "| run-001 | 32 | 87.4 | succeeded |",
        "| run-002 | 64 | — | running |",
        "",
        "> Linked to experiment `exp-001` and checkpoint `asset-003`.",
      ].join("\n"),
      links: ["knowledges/gpu-retry-playbook.md"],
    },
    {
      name: "GPU retry playbook",
      relPath: "knowledges/gpu-retry-playbook.md",
      hostPath: "",
      excerpt: "Operational notes for recovering failed MolQ and Slurm attempts.",
      status: "draft",
      tags: ["operations", "molq", "gpu"],
      body: [
        "# GPU retry playbook",
        "",
        "1. Inspect the failed execution log.",
        "2. Reduce `batch_size` by half.",
        "3. Resume with the same config hash for provenance continuity.",
      ].join("\n"),
      links: ["knowledges/alphafold-benchmark.md"],
    },
  ].map((note) => [note.relPath, note]),
);

for (const [cls, name, excerpt, hostPath] of [
  [
    "Finding",
    "Integrator energy conservation",
    "The 0.5 fs examples conserve energy most closely.",
    "projects/nve-drift/experiments/integrator-benchmark",
  ],
  [
    "Observation",
    "Temperature stability",
    "The thermostat examples stay near 300 K.",
    "projects/nve-drift",
  ],
  [
    "Report",
    "GPU memory failure",
    "Batch size 128 exceeded available memory. Retry with 32.",
    "projects/protein-folding/experiments/alphafold-baseline",
  ],
  [
    "Plan",
    "Thermostat validation",
    "Bind a workflow, then compare thermostat relaxation times.",
    "projects/nve-drift/experiments/thermostat-validation",
  ],
  [
    "Literature",
    "Molecular simulation methods",
    "Background reading for integration and energy conservation.",
    "",
  ],
]) {
  const relPath = documentRelPath(hostPath, name);
  const note: ShowcaseNote = {
    cls,
    name,
    relPath,
    hostPath,
    excerpt,
    status: "active",
    tags: ["example", cls.toLowerCase()],
    body: `# ${name}\n\n${excerpt}\n\nSynthetic example for interface exploration.\n\n[@derived_from benchmark](molab:experiment/exp-nve/run/md-001)`,
    links: [],
  };
  notes.set(relPath, note);
}

// distil-mace-les: the project Goal and the scaling Plan the redesign frames show.
for (const note of [
  {
    cls: "Goal",
    name: "goal",
    relPath: "projects/distil-mace-les/knowledges/goal.md",
    hostPath: "projects/distil-mace-les",
    excerpt: "A PiNet2 potential for EC/EMC 3:7 w/w that reproduces MACE-LES-S at 363 K",
    body: "# A PiNet2 potential for EC/EMC 3:7 w/w that reproduces MACE-LES-S at 363 K\n\n## Outcome\n\nA distilled PiNet2 model whose 363 K density and RDFs match the MACE-LES-S teacher.\n",
  },
  {
    cls: "Plan",
    name: "scaling-plan",
    relPath: "projects/distil-mace-les/experiments/scaling/knowledges/scaling-plan.md",
    hostPath: "projects/distil-mace-les/experiments/scaling",
    excerpt: "GAFF timings on ecemc_80, ecemc_160 and ecemc_640.",
    body: "# Scaling plan\n\nGAFF timings on ecemc_80, ecemc_160 and ecemc_640.\n",
  },
]) {
  notes.set(note.relPath, { ...note, status: "active", tags: [], links: [] });
}

// L10: one document stored as HTML — prose in <molab-markdown>, components as elements.
notes.set("knowledges/integrator-glossary.html", {
  cls: "Note",
  name: "Integrator glossary",
  relPath: "knowledges/integrator-glossary.html",
  hostPath: "",
  excerpt: "Terms used across the integrator benchmark.",
  status: "active",
  tags: ["glossary"],
  body: [
    "<molab-markdown>",
    "Terms used across the integrator benchmark. This document is stored as **HTML**.",
    "",
    "## Energy drift",
    "",
    "The slope of total energy over time, per atom, in eV/atom/ps.",
    "</molab-markdown>",
    '<molab-run-table experiment="molab:experiment/exp-nve" columns="timestep_fs,driver,energy_drift" where="ensemble=nve"></molab-run-table>',
    "<molab-markdown>",
    "## Timestep",
    "",
    '!!! tip "Rule of thumb"',
    "    Flexible O–H bonds need about 1 fs.",
    "</molab-markdown>",
  ].join("\n"),
  links: [],
});

// L10 v3: the showcase documents use their class templates (MkDocs blocks + <molab-…> components).
const EXP_NVE = "molab:experiment/exp-nve";
const RUN_FAILED = "molab:experiment/exp-nve/run/md-009";
const TEMPLATE_BODIES: Record<string, string> = {
  "AlphaFold benchmark findings": [
    "# AlphaFold benchmark findings",
    "",
    "The `bf16` baseline converged fastest while preserving mean pLDDT. It ran in [AlphaFold Baseline](molab:experiment/exp-001).",
    "",
    "## Results",
    "",
    "| run | batch | pLDDT |",
    "| --- | ---: | ---: |",
    "| run-001 | 32 | 87.4 |",
    "| run-002 | 64 | — |",
    "",
    "## Next steps",
    "",
    '!!! tip "Rerun at batch 64"',
    "    Once the memory fix lands, rerun with the same seeds and compare pLDDT per target.",
  ].join("\n"),
  "Integrator energy conservation": [
    '!!! success "Claim"',
    "    Energy drift grows about four-fold for each doubling of the timestep; 0.5 fs keeps it under 4·10⁻⁵ eV/atom/ps for both drivers.",
    "",
    "## Evidence",
    "",
    '=== "Chart"',
    "",
    `    ::molab-metric-chart{experiment=${EXP_NVE} y=energy_drift x=timestep_fs by=driver}`,
    "",
    '=== "Runs"',
    "",
    `    ::molab-run-table{experiment=${EXP_NVE} columns=timestep_fs,driver,energy_drift where="ensemble=nve"}`,
    "",
    "## Holds under",
    "",
    '::molab-params{ensemble="nve, nvt" steps=500 system=water-216}',
    "",
    "## Builds on",
    "",
    "[Molecular simulation methods](knowledges/molecular-simulation-methods.md)",
  ].join("\n"),
  "GPU memory failure": [
    '!!! failure "Molecular dynamics failed"',
    "    Energy drift exceeded the tolerance at 2 fs.",
    "",
    `::molab-run-ref{ref=${RUN_FAILED}}`,
    "",
    "## Evidence",
    "",
    `::molab-log{run=${RUN_FAILED}}`,
    "",
    "## Cause",
    "",
    "The timestep exceeds the stability limit for the O–H stretch; the drift grows quadratically with the timestep.",
    "",
    "## Remedy",
    "",
    "- [x] Rerun at 1 fs",
    "- [ ] Add SHAKE constraints and retry 2 fs",
  ].join("\n"),
  "Temperature stability": [
    "The thermostat examples stay within **2 K of 300 K** after 5 ps, for both thermostats.",
    "",
    "## Seen in",
    "",
    '::molab-run-ref{refs="molab:experiment/exp-nve/run/md-002 molab:experiment/exp-nve/run/md-004"}',
    "",
    "## Untested",
    "",
    '!!! warning "Not yet tested at 2 fs"',
    "    The 2 fs runs failed on energy drift before equilibrating.",
  ].join("\n"),
  "Thermostat validation": [
    '!!! abstract "Goal"',
    "    Pick the largest timestep that keeps NVE energy drift below 1·10⁻⁴ eV/atom/ps.",
    "",
    "## Work items",
    "",
    "- [x] Baseline at 0.5 fs",
    "- [ ] Sweep 0.5 / 1 / 2 fs × two drivers",
    "- [ ] Write the finding",
  ].join("\n"),
  "Molecular simulation methods": [
    '::molab-citation{title="Verlet integrators, revisited: energy drift at large timesteps" authors="A. Leimkuhler, C. Matthews" year=2015 venue="Molecular Physics 113(4)" doi=10.1080/00268976.2014.987}',
    "",
    '??? abstract "Abstract"',
    "    We study long-time energy drift of velocity-Verlet in molecular dynamics and show that drift scales with the square of the timestep for smooth potentials.",
    "",
    "## Key points",
    "",
    "- Drift ∝ Δt² below the stability limit.",
    "- Constraint algorithms add a linear term.",
    "",
    "## Notes",
    "",
    '!!! quote "§4.2"',
    "    For water with flexible O–H bonds the stable limit is near 1 fs.",
  ].join("\n"),
};
for (const note of notes.values()) {
  const body = TEMPLATE_BODIES[note.name];
  if (body) note.body = body;
}

for (const example of planning) {
  const relPath = documentRelPath("", example.name);
  notes.set(relPath, {
    ...example,
    relPath,
    hostPath: "",
    status: example.fields.status ?? "active",
    tags: ["validation", example.cls.toLowerCase()],
    body: `# ${example.name}\n\n${example.excerpt}\n`,
  });
}

const manuscript = getFile("manuscript/main.tex");
if (manuscript?.content)
  notes.set("knowledges/integrator-benchmark.tex", {
    name: "Integrator benchmark.tex",
    relPath: "knowledges/integrator-benchmark.tex",
    hostPath: "",
    cls: "Manuscript",
    excerpt: "TeX manuscript with a results table",
    status: "draft",
    tags: ["example", "manuscript"],
    body: manuscript.content,
    links: [],
  });
for (const note of lineageNotes) {
  notes.set(note.relPath, {
    ...note,
    status: "active",
    tags: ["example", "lineage", note.cls.toLowerCase()],
    body: `# ${note.name}\n\n${note.excerpt}\n`,
    links: [],
  });
}
for (const note of notes.values()) {
  const typed = lineageLinks[note.relPath];
  const links =
    typed ?? note.links.map((target) => ({ target, role: "references", label: target }));
  if (links.length > 0)
    note.body += `\n## References\n\n${links.map((link) => `- [@${link.role} ${link.label}](${link.target})`).join("\n")}\n`;
}
const initialKnowledgeEdges = showcaseKnowledgeEdges(notes);
for (const note of notes.values())
  note.links = initialKnowledgeEdges
    .filter((edge) => edge.source === note.relPath)
    .map((edge) => edge.target);

for (const note of notes.values()) writeFile(note.relPath, note.body);

/** A stable, spread-out edit history so the landing's Writing gauge has days to draw. */
const showcaseTimes = (relPath: string): { updatedAt: string; createdAt: string } => {
  let hash = 0;
  for (const char of relPath) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const day = 86_400_000;
  const updated = Date.now() - (hash % 13) * day - (hash % 7) * 3_600_000;
  return {
    updatedAt: new Date(updated).toISOString(),
    createdAt: new Date(updated - ((hash >>> 3) % 9) * day).toISOString(),
  };
};

/** The server's display title: the first H1, else the name (mock records carry no `title`). */
const noteTitle = (note: ShowcaseNote): string =>
  /^#\s+(.+)$/m.exec(note.body ?? "")?.[1]?.trim() || note.name;

const documentFormat = (path: string) =>
  path.endsWith(".tex") ? "tex" : path.endsWith(".html") ? "html" : "md";

export const showcaseDocuments = () =>
  [...notes.values()].map(({ name, cls, relPath }) => ({ name, cls: cls ?? "Note", relPath }));

const noteSummary = (note: ShowcaseNote) => ({
  cls: note.cls ?? "Note",
  name: note.name,
  title: noteTitle(note),
  relPath: note.relPath,
  hostPath: note.hostPath,
  excerpt: note.excerpt,
  status: note.status,
  tags: note.tags,
  format: documentFormat(note.relPath),
  ...showcaseTimes(note.relPath),
});

/** Resolve only the sources this note actually embeds; sharing this projection
 * keeps GET and post-edit responses consistent with the graph and backlinks. */
const noteCards = (path: string): EntityCard[] =>
  showcaseKnowledgeEdges(notes)
    .filter((edge) => edge.source === path)
    .flatMap<EntityCard>((edge) => {
      const doc = notes.get(edge.target);
      if (edge.kind === "document" || edge.kind === "missing")
        return [
          {
            kind: doc?.cls?.toLowerCase() ?? "knowledge",
            id: edge.target,
            title: doc?.name ?? edge.target,
            relPath: edge.target,
            status: doc?.status ?? null,
            missing: !doc,
          },
        ];
      if (edge.kind !== "ref") return [];
      const id = edge.target.split("/").pop() ?? "";
      const hit = [
        { kind: "run", entity: getRun(id) },
        { kind: "experiment", entity: getExperiment(id) },
        { kind: "project", entity: getProject(id) },
        { kind: "asset", entity: getAsset(id) },
      ].find((candidate) => candidate.entity?.ref === edge.target);
      return [
        {
          kind: hit?.kind ?? "reference",
          id,
          title: hit?.entity?.name ?? edge.target,
          ref: edge.target,
          status: hit?.entity && "status" in hit.entity ? hit.entity.status : null,
          missing: !hit,
        },
      ];
    });

const servedWorkspaces = [
  {
    key: "feature-showcase",
    label: "Feature showcase",
    isRemote: false,
    path: "/mock-workspace",
    active: true,
    unreachable: false,
    needsAuth: false,
  },
];

export const featureShowcaseHandlers = [
  ...showcaseHistoryHandlers(notes),
  ...createKnowledgeRelationHandlers(notes, writeFile),
  http.get("/api/workspaces", () => HttpResponse.json(servedWorkspaces)),
  http.post("/api/workspaces", () =>
    HttpResponse.json(
      {
        detail:
          "The offline showcase serves /mock-workspace. Use a real server to add another workspace.",
      },
      { status: 409 },
    ),
  ),
  http.delete("/api/workspaces/:key", () =>
    HttpResponse.json({ detail: "The showcase workspace must remain served" }, { status: 409 }),
  ),
  http.get("/api/health", () => HttpResponse.json({ status: "ok", mock: true })),

  http.get(workspaceRoute("/api/knowledge/graph"), () =>
    HttpResponse.json({
      nodes: [...notes.values()].map(noteSummary),
      edges: showcaseKnowledgeEdges(notes),
    }),
  ),

  http.get(workspaceRoute("/api/knowledge"), ({ request }) => {
    const url = new URL(request.url);
    const tag = url.searchParams.get("tag");
    const status = url.searchParams.get("status");
    const filtered = [...notes.values()].filter(
      (note) => (!tag || note.tags.includes(tag)) && (!status || note.status === status),
    );
    return HttpResponse.json({
      notes: filtered.map(noteSummary),
      references: [
        {
          name: "alphafold-paper",
          relPath: "references/alphafold-paper",
          title: "Highly accurate protein structure prediction with AlphaFold",
          authors: ["Jumper et al."],
          venue: "Nature",
          year: 2021,
          doi: "10.1038/s41586-021-03819-2",
          url: "https://doi.org/10.1038/s41586-021-03819-2",
        },
      ],
      total: filtered.length + 1,
    });
  }),

  http.get("/api/knowledge/note", ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    const note = notes.get(path);
    if (!note) return HttpResponse.json({ detail: "Note not found" }, { status: 404 });
    return HttpResponse.json({
      name: note.name,
      relPath: note.relPath,
      cls: note.cls ?? "Note",
      body: note.body,
      ...showcaseNarrative(note, notes),
      links: note.links,
      fields: note.fields ?? {},
      format: documentFormat(note.relPath),
      ...showcaseTimes(note.relPath),
      cards: noteCards(path),
    });
  }),

  http.get(workspaceRoute("/api/knowledge/search"), ({ request }) => {
    const query = (new URL(request.url).searchParams.get("q") ?? "").toLowerCase();
    const hits = [...notes.values()]
      .filter((note) => `${note.name} ${note.body}`.toLowerCase().includes(query))
      .map((note) => ({
        path: note.relPath,
        title: note.name,
        cls: note.cls ?? "Note",
        snippet: note.excerpt,
        tags: note.tags,
      }));
    return HttpResponse.json({ hits, truncated: false });
  }),

  http.get(workspaceRoute("/api/knowledge/backlinks"), ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    const sources = new Set(
      showcaseKnowledgeEdges(notes)
        .filter((edge) => edge.kind === "document" && edge.target === path)
        .map((edge) => edge.source),
    );
    return HttpResponse.json({
      backlinks: [...notes.values()].filter((note) => sources.has(note.relPath)).map(noteSummary),
    });
  }),

  http.get(workspaceRoute("/api/knowledge/entity-backlinks"), ({ request }) => {
    const params = new URL(request.url).searchParams;
    const kind = params.get("kind");
    const experimentId = params.get("experimentId") ?? "";
    const runId = params.get("runId") ?? "";
    const entity =
      kind === "asset"
        ? `molab:asset/${params.get("assetId") ?? ""}`
        : kind === "run"
          ? (getRun(runId)?.ref ?? `molab:experiment/${experimentId}/run/${runId}`)
          : kind === "experiment"
            ? (getExperiment(experimentId)?.ref ?? `molab:experiment/${experimentId}`)
            : `molab:project/${params.get("projectId") ?? ""}`;
    const backlinks = showcaseKnowledgeEdges(notes)
      .filter((edge) => edge.kind === "ref" && edge.target === entity)
      .map((edge) => ({
        path: edge.source,
        title: notes.get(edge.source)?.name ?? edge.source,
        cls: notes.get(edge.source)?.cls ?? "Note",
        role: edge.role,
      }));
    return HttpResponse.json({ entity, backlinks });
  }),

  http.put(workspaceRoute("/api/knowledge/doc"), async ({ request }) => {
    const url = new URL(request.url);
    const path = url.searchParams.get("path") ?? "";
    const note = notes.get(path);
    if (!note) return HttpResponse.json({ detail: "Note not found" }, { status: 404 });
    const body = (await request.json()) as { body?: string };
    note.body = body.body ?? note.body;
    note.excerpt = note.body.slice(0, 160);
    note.links = showcaseKnowledgeEdges(notes)
      .filter((edge) => edge.source === path)
      .map((edge) => edge.target);
    writeFile(note.relPath, note.body);
    return HttpResponse.json({
      name: note.name,
      relPath: note.relPath,
      cls: note.cls ?? "Note",
      body: note.body,
      ...showcaseNarrative(note, notes),
      links: note.links,
      fields: note.fields ?? {},
      format: documentFormat(note.relPath),
      updatedAt: new Date().toISOString(),
      createdAt: showcaseTimes(note.relPath).createdAt,
      cards: noteCards(path),
    });
  }),

  http.get(workspaceRoute("/api/knowledge/doc/fields"), ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    const note = notes.get(path);
    if (!note) return HttpResponse.json({ detail: "Note not found" }, { status: 404 });
    return HttpResponse.json({
      relPath: note.relPath,
      cls: note.cls ?? "Note",
      fields: note.fields ?? {},
      digest: `sha256:${Date.now().toString(16)}`,
    });
  }),

  http.patch(workspaceRoute("/api/knowledge/doc/fields"), async ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    const note = notes.get(path);
    if (!note) return HttpResponse.json({ detail: "Note not found" }, { status: 404 });
    const payload = (await request.json()) as { fields?: Record<string, unknown> };
    note.fields = payload.fields ?? {};
    if (typeof note.fields.status === "string") note.status = note.fields.status;
    return HttpResponse.json({
      relPath: note.relPath,
      cls: note.cls ?? "Note",
      fields: note.fields,
      digest: `sha256:${Date.now().toString(16)}`,
    });
  }),

  http.patch(workspaceRoute("/api/knowledge/doc/meta"), async ({ request }) => {
    const url = new URL(request.url);
    const path = url.searchParams.get("path") ?? "";
    const note = notes.get(path);
    if (!note) return HttpResponse.json({ detail: "Note not found" }, { status: 404 });
    const body = (await request.json()) as { tags?: string[] };
    if (body.tags) note.tags = body.tags;
    return HttpResponse.json(noteSummary(note));
  }),

  http.post(workspaceRoute("/api/knowledge/doc"), async ({ request }) => {
    const body = (await request.json()) as {
      name?: string;
      body?: string;
      hostPath?: string | null;
      cls?: string;
      fields?: Record<string, unknown>;
      format?: "md" | "html" | "tex";
    };
    const name = body.name ?? "note";
    const hostPath = body.hostPath ?? "";
    const mdPath = documentRelPath(hostPath, name);
    const format = body.cls === "Manuscript" ? "tex" : (body.format ?? "md");
    if (format === "tex" && body.cls !== "Manuscript")
      return HttpResponse.json({ detail: "TeX requires a Manuscript." }, { status: 422 });
    const relPath = mdPath.replace(/\.md$/, `.${format}`);
    const note: ShowcaseNote = {
      cls: body.cls ?? "Note",
      name,
      relPath,
      hostPath,
      excerpt: body.body ?? "",
      status: "active",
      tags: [],
      body: body.body ?? "",
      links: [],
      fields: body.fields,
    };
    if (notes.has(relPath))
      return HttpResponse.json({ detail: "Document already exists" }, { status: 409 });
    notes.set(relPath, note);
    writeFile(relPath, note.body);
    return HttpResponse.json(noteSummary(note), { status: 201 });
  }),

  http.patch(workspaceRoute("/api/knowledge/doc"), async ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    const note = notes.get(path);
    if (!note) return HttpResponse.json({ detail: "Note not found" }, { status: 404 });
    const body = (await request.json()) as { name?: string | null; hostPath?: string | null };
    if (body.name) note.name = body.name;
    if (body.hostPath !== undefined && body.hostPath !== null && body.hostPath !== note.hostPath) {
      const file = note.relPath.split("/").pop() ?? `${documentSlug(note.name)}.md`;
      const hostPath = body.hostPath;
      const relPath = hostPath === "" ? `knowledges/${file}` : `${hostPath}/knowledges/${file}`;
      notes.delete(path);
      deleteFile(path);
      note.hostPath = hostPath;
      note.relPath = relPath;
      notes.set(relPath, note);
      writeFile(relPath, note.body);
    }
    return HttpResponse.json(noteSummary(note));
  }),

  http.delete(workspaceRoute("/api/knowledge/doc"), ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    notes.delete(path);
    deleteFile(path);
    return HttpResponse.json({ message: `note ${path} deleted` });
  }),

  http.post(workspaceRoute("/api/knowledge/doc/embed"), async ({ request }) => {
    const body = (await request.json()) as { role?: string; target?: string; text?: string };
    const srcPath = new URL(request.url).searchParams.get("path") ?? "";
    const note = notes.get(srcPath);
    if (!note) return HttpResponse.json({ detail: "Note not found" }, { status: 404 });
    const target = body.target ?? "run-001";
    note.body += `\n[@${body.role ?? "references"} ${body.text ?? target}](${target})\n`;
    note.links.push(target);
    writeFile(srcPath, note.body);
    return HttpResponse.json({
      srcPath,
      target: body.target ?? "run-001",
      role: body.role ?? "references",
    });
  }),
  http.get(workspaceRoute("/api/knowledge/doc/export"), ({ request }) => {
    const note = notes.get(new URL(request.url).searchParams.get("path") ?? "");
    return note
      ? new HttpResponse(note.body, {
          headers: {
            "Content-Type": "text/markdown; charset=utf-8",
            "Content-Disposition": `attachment; filename="${note.relPath.split("/").pop()}"`,
          },
        })
      : HttpResponse.json({ detail: "Note not found" }, { status: 404 });
  }),
  http.get(workspaceRoute("/api/knowledge/export"), ({ request }) => {
    const hostPath = new URL(request.url).searchParams.get("hostPath");
    const archive = Object.fromEntries(
      [...notes.values()]
        .filter((n) => hostPath == null || n.hostPath === hostPath)
        .map((n) => [n.relPath, strToU8(n.body)]),
    );
    return new HttpResponse(new Blob([Uint8Array.from(zipSync(archive)).buffer]), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="knowledge.zip"',
      },
    });
  }),
  http.post(workspaceRoute("/api/knowledge/doc/media"), async ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    if (!notes.has(path)) return HttpResponse.json({ detail: "Note not found" }, { status: 404 });
    const form = await request.formData();
    const file = form.get("file") as File | null;
    if (!file) return HttpResponse.json({ detail: "Missing media file" }, { status: 400 });
    const mediaPath = `${path}.media/${file.name}`;
    writeFile(mediaPath, new Uint8Array(await file.arrayBuffer()));
    return HttpResponse.json({ path: mediaPath }, { status: 201 });
  }),
  http.post(
    workspaceRoute("/api/projects/:projectId/experiments/:experimentId/runs/:runId/:operation"),
    async ({ params, request }) => {
      if (params.operation !== "harvest") return;
      const run = getRun(String(params.runId));
      if (!run || run.projectId !== params.projectId || run.experimentId !== params.experimentId)
        return HttpResponse.json({ detail: "Run not found" }, { status: 404 });
      const body = (await request.json()) as { name?: string; narrative?: string; cls?: string };
      const narrative = body.narrative?.trim() ?? "";
      if (!narrative) {
        return HttpResponse.json({ detail: "narrative required" }, { status: 400 });
      }
      const hostPath = getExperiment(run.experimentId)?.path ?? "";
      const name = body.name ?? `${run.id}-${params.operation}`;
      const relPath = documentRelPath(hostPath, name);
      const reportBody = `# ${name}\n\n${narrative}\n\n[@derived_from ${run.id}](${run.ref})`;
      notes.set(relPath, {
        cls: body.cls ?? "Finding",
        name,
        relPath,
        hostPath,
        status: "active",
        tags: ["example"],
        excerpt: narrative,
        body: reportBody,
        links: [run.ref ?? ""],
      });
      writeFile(relPath, reportBody);
      return HttpResponse.json({ name, path: relPath }, { status: 201 });
    },
  ),
];
