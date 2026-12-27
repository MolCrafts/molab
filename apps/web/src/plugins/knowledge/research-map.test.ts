import { describe, expect, it } from "@rstest/core";
import type { KnowledgeGraphResponse as KnowledgeGraph } from "@/api/generated/models/KnowledgeGraphResponse";
import { lanesBetween, layoutKnowledgeMap } from "./map-layout";
import { buildResearchMap } from "./research-map";

const node = (relPath: string, cls: string, name: string, excerpt = "", title = "") => ({
  relPath,
  cls,
  name,
  title,
  excerpt,
  hostPath: "",
});
const link = (source: string, target: string, role = "derived_from", kind = "document") => ({
  source,
  target,
  role: role as KnowledgeGraph["edges"][number]["role"],
  kind: kind as KnowledgeGraph["edges"][number]["kind"],
});

/** The entry with *id*; a missing one fails the test that asked for it. */
const byId = <T extends { id: string }>(entries: readonly T[], id: string): T => {
  const entry = entries.find((candidate) => candidate.id === id);
  if (entry === undefined) throw new Error(`no entry ${id}`);
  return entry;
};

const PLAN = "knowledges/plan.md";
const HYP = "knowledges/hypothesis.md";
const OBS = "knowledges/observation.md";
const REPORT = "knowledges/stage-1.md";
const FFV = "projects/p/experiments/porosity/knowledges/ffv.md";
const WATER = "projects/p/experiments/water-network/knowledges/water.md";
const REVISED = "knowledges/plan-rev2.md";

/** The shape of ~/work/pbix-aem: documents derived from the Plan, findings filed under experiments. */
const graph: KnowledgeGraph = {
  nodes: [
    node(PLAN, "Plan", "PBIX AEM modeling plan", "How do crosslinks change free volume?"),
    node(HYP, "Hypothesis", "hypothesis"),
    node(OBS, "Observation", "observation"),
    node(REPORT, "Report", "Stage 1 equilibrated"),
    node(FFV, "Finding", "ffv-psd-dry-wet", "Dry FFV rises with crosslinking"),
    node(WATER, "Finding", "water-network-80c"),
    node(REVISED, "Plan", "Plan, revision 2"),
    node("knowledges/brief.md", "Note", "brief"),
  ],
  edges: [
    link(HYP, PLAN),
    link(OBS, PLAN),
    link(REPORT, PLAN),
    link(REPORT, FFV),
    link(REVISED, PLAN, "derived_from"),
    link(REVISED, FFV),
    link(FFV, "molab:asset/01a", "derived_from", "ref"),
    link(FFV, "https://doi.org/10.1/x", "cites", "external"),
    link(FFV, "knowledges/gone.md", "references", "missing"),
    link("knowledges/brief.md", PLAN),
    link(FFV, FFV, "references"),
    link(REPORT, PLAN),
  ],
};
describe("research map", () => {
  const map = buildResearchMap(graph);
  const at = (id: string) => byId(map.nodes, id);
  const has = (from: string, to: string, role: string) =>
    map.edges.some((edge) => edge.from === from && edge.to === to && edge.role === role);

  it("makes every research document a node, and nothing that is not a knowledge document", () => {
    expect(map.nodes.map((entry) => entry.id)).toEqual([
      PLAN,
      HYP,
      OBS,
      REPORT,
      FFV,
      WATER,
      REVISED,
    ]);
    expect(at(PLAN)).toMatchObject({
      cls: "Plan",
      title: "PBIX AEM modeling plan",
      excerpt: "How do crosslinks change free volume?",
    });
    expect(at(FFV).host).toBe("porosity");
    expect(at(PLAN).host).toBeNull();
  });

  it("shows a document's display title, and its name only when it has none", () => {
    const titled = buildResearchMap({
      nodes: [
        node("a.md", "Hypothesis", "h-dry-ffv", "", "交联降低干态自由体积"),
        node("b.md", "Finding", "ffv-psd"),
      ],
      edges: [],
    });
    expect(titled.nodes.map((entry) => entry.title)).toEqual(["交联降低干态自由体积", "ffv-psd"]);
  });

  it("breaks a long column into shorter ones, without moving anything past what refers to it", () => {
    const many = [...Array(20).keys()].map((index) =>
      node(`h${index}.md`, "Hypothesis", `h${index}`),
    );
    const wide = buildResearchMap({
      nodes: [node("plan.md", "Plan", "plan"), ...many, node("finding.md", "Finding", "finding")],
      edges: [...many.map((doc) => link(doc.relPath, "plan.md")), link("finding.md", "h0.md")],
    });
    const laid = layoutKnowledgeMap(wide);
    const perColumn = new Map<number, number>();
    for (const entry of laid) perColumn.set(entry.x, (perColumn.get(entry.x) ?? 0) + 1);
    expect([...perColumn.values()]).toEqual([1, 9, 9, 2, 1]);
    const x = (id: string) => byId(laid, id).x;
    for (const edge of wide.edges) expect(x(edge.to)).toBeLessThan(x(edge.from));
  });

  it("draws an arrow for every link between two nodes, in the direction of the reference, with the link's role", () => {
    expect(has(HYP, PLAN, "derived_from")).toBe(true);
    expect(has(REPORT, FFV, "derived_from")).toBe(true);
    expect(has(REVISED, PLAN, "derived_from")).toBe(true);
    expect(has(PLAN, HYP, "derived_from")).toBe(false);
    // Links from hidden documents, self-links and links that leave the map are not arrows; the same link twice is one arrow.
    expect(map.edges).toHaveLength(6);
    expect(map.edges.filter((edge) => edge.from === REPORT && edge.to === PLAN)).toHaveLength(1);
  });

  it("keeps a document's references that leave the map, for its preview", () => {
    expect(at(FFV).refs).toEqual([
      { target: "molab:asset/01a", role: "derived_from", kind: "ref" },
      { target: "https://doi.org/10.1/x", role: "cites", kind: "external" },
      { target: "knowledges/gone.md", role: "references", kind: "missing" },
    ]);
    expect(at(PLAN).refs).toEqual([]);
  });

  it("notes the experiment a document is filed under", () => {
    expect(at(FFV).note).toBe("Filed under porosity");
    expect(at(PLAN).note).toBe("");
  });

  it("reads a document's state from its verdict, else its status", () => {
    const reasoned = buildResearchMap({
      nodes: [
        { ...node(HYP, "Hypothesis", "claim"), verdict: "refuted" },
        { ...node("m.md", "Plan", "plan"), status: "met" },
        node(FFV, "Finding", "ffv"),
      ],
      edges: [link(FFV, HYP, "contradicts")],
    });
    expect(reasoned.nodes.map((entry) => entry.state)).toEqual(["refuted", "met", null]);
  });

  it("does not mutate its input and is empty, not broken, for an empty workspace", () => {
    const before = JSON.stringify(graph);
    buildResearchMap(graph);
    expect(JSON.stringify(graph)).toBe(before);
    const empty = buildResearchMap({ nodes: [], edges: [] });
    expect(empty).toEqual({ nodes: [], edges: [] });
    expect(layoutKnowledgeMap(empty)).toEqual([]);
  });
});

describe("research map layout", () => {
  const map = buildResearchMap(graph);
  const placed = layoutKnowledgeMap(map);
  const at = (id: string) => byId(placed, id);

  it("places every node once, each to the right of everything it rests on", () => {
    expect(placed.map((entry) => entry.id).sort()).toEqual(
      map.nodes.map((entry) => entry.id).sort(),
    );
    for (const edge of map.edges)
      expect([edge.from, edge.to, at(edge.to).x < at(edge.from).x]).toEqual([
        edge.from,
        edge.to,
        true,
      ]);
  });

  it("places a document right of what it cites, as of what it rests on", () => {
    const cited = buildResearchMap({
      nodes: [node("plan.md", "Plan", "plan"), node("paper.md", "Literature", "paper")],
      edges: [link("plan.md", "paper.md", "cites")],
    });
    const laid = layoutKnowledgeMap(cited);
    expect(byId(laid, "paper.md").x).toBeLessThan(byId(laid, "plan.md").x);
  });

  it("runs a link past the columns in between without touching a node", () => {
    // Columns of 3 and 2 rows sit between the ends, so a straight line would cross nodes.
    const chain = ["a0", "a1", "a2"].map((id) => node(id, "Finding", id));
    const next = ["b0", "b1"].map((id) => node(id, "Finding", id));
    const crossing = buildResearchMap({
      nodes: [
        node("paper", "Literature", "paper"),
        ...chain,
        ...next,
        node("end", "Report", "end"),
      ],
      edges: [
        ...chain.map((doc) => link(doc.relPath, "paper")),
        ...next.map((doc) => link(doc.relPath, "a1")),
        link("end", "b0"),
        link("end", "paper", "cites"),
      ],
    });
    const laid = layoutKnowledgeMap(crossing);
    for (const [from, to] of [
      ["end", "paper"],
      ["paper", "end"],
    ]) {
      const lanes = lanesBetween(laid, byId(laid, from), byId(laid, to));
      expect(lanes).toHaveLength(2);
      for (const lane of lanes)
        for (const entry of laid) {
          const crosses =
            entry.x >= Math.min(lane.enter, lane.leave) &&
            entry.x < Math.max(lane.enter, lane.leave) &&
            entry.y <= lane.y &&
            lane.y <= entry.y + entry.height;
          expect([entry.id, crosses]).toEqual([entry.id, false]);
        }
      // In the direction of the link.
      expect(Math.sign(lanes[1].enter - lanes[0].enter)).toBe(from === "paper" ? 1 : -1);
    }
    expect(lanesBetween(laid, byId(laid, "a0"), byId(laid, "paper"))).toEqual([]);
  });

  it("never overlaps two nodes", () => {
    for (const a of placed)
      for (const b of placed) {
        if (a.id >= b.id) continue;
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect([a.id, b.id, apart]).toEqual([a.id, b.id, true]);
      }
  });

  it("terminates on a circle of references", () => {
    const circular = buildResearchMap({
      nodes: [node("a.md", "Finding", "a"), node("b.md", "Finding", "b")],
      edges: [link("a.md", "b.md"), link("b.md", "a.md")],
    });
    const laid = layoutKnowledgeMap(circular);
    expect(laid.map((entry) => entry.id).sort()).toEqual(["a.md", "b.md"]);
    expect(new Set(laid.map((entry) => entry.x)).size).toBe(2);
  });
});
