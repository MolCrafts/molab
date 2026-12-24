/** A small, linked planning example for the workspace Knowledge views. */
export const planning = [
  {
    cls: "Roadmap",
    name: "Integrator validation roadmap",
    excerpt: "Compare the two drivers before choosing the production timestep.",
    fields: {
      stages: [
        { id: "baseline", title: "Measure drift", depends_on: [] },
        { id: "review", title: "Review failed runs", depends_on: ["baseline"] },
        { id: "publish", title: "Publish comparison", depends_on: ["review"] },
      ],
    },
    links: ["knowledges/validation-checklist.md", "knowledges/drift-threshold.md"],
  },
  {
    cls: "Todo",
    name: "Validation checklist",
    excerpt: "One measurement is complete. Review is pending and publication is blocked.",
    fields: {
      items: [
        { id: "run", title: "Compare the baseline runs", stage: "baseline", status: "done" },
        { id: "check", title: "Review the interrupted run", stage: "review", status: "open" },
        { id: "write", title: "Publish the table", stage: "publish", status: "blocked" },
      ],
    },
    links: ["knowledges/timestep-selection.md"],
  },
  {
    cls: "Milestone",
    name: "Drift threshold",
    excerpt: "Both baseline measurements pass the agreed threshold.",
    fields: {
      criterion: "Drift below 0.0001 eV/atom/ps for both drivers at 0.5 fs",
      status: "met",
      stage: "baseline",
    },
    links: [
      "projects/nve-drift/experiments/integrator-benchmark/knowledges/integrator-energy-conservation.md",
    ],
  },
  {
    cls: "Decision",
    name: "Timestep selection",
    excerpt:
      "Use the 0.5 fs baseline for the next comparison. Keep the 2 fs results for failure analysis.",
    fields: { status: "made" },
    links: ["knowledges/drift-threshold.md"],
  },
];
