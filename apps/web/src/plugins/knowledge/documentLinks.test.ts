import { describe, expect, it } from "@rstest/core";
import { DocRelation } from "@/api/generated/models/DocRelation";
import { KnowledgeGraphEdge as Edge } from "@/api/generated/models/KnowledgeGraphEdge";
import { incomingLinks, openingParagraph, outgoingLinks } from "./documentLinks";

const doc = (relPath: string, cls: string, title: string, verdict: string | null = null) => ({
  relPath,
  cls,
  title,
  name: relPath,
  excerpt: "",
  verdict,
});
const claim = doc("k/claim.md", "Hypothesis", "D falls with 1/L", "supported");
const paper = doc("k/paper.md", "Literature", "Size dependence");

describe("outgoingLinks", () => {
  const links = outgoingLinks(
    {
      relations: [
        {
          id: 0,
          target: "molab:asset/01a",
          role: DocRelation.role.DERIVED_FROM,
          label: "01a",
          kind: DocRelation.kind.REF,
        },
        {
          id: 1,
          target: claim.relPath,
          role: DocRelation.role.SUPPORTS,
          label: "claim.md",
          kind: DocRelation.kind.DOCUMENT,
        },
        {
          id: 2,
          target: "k/gone.md",
          role: DocRelation.role.CITES,
          label: "gone.md",
          kind: DocRelation.kind.MISSING,
        },
      ],
      cards: [
        { kind: "asset", id: "01a", title: "fit", ref: "molab:asset/01a" },
        { kind: "Hypothesis", id: "x", title: "claim", relPath: claim.relPath },
        { kind: "run", id: "r", title: "run 7", ref: "molab:run/r" },
      ],
    },
    [claim, paper],
  );

  it("names each target by what it is, with a claim's verdict", () => {
    expect(
      links.slice(0, 2).map(({ role, title, kind, state }) => [role, title, kind, state]),
    ).toEqual([
      ["Derived from", "fit", "asset", null],
      ["Supports", "D falls with 1/L", "Hypothesis", "supported"],
    ]);
  });

  it("marks a link whose document is gone", () => {
    expect(links.filter((link) => link.missing).map((link) => link.target)).toEqual(["k/gone.md"]);
  });

  it("adds an entity the text mentions once, without a role", () => {
    expect(links.slice(3).map(({ role, title }) => [role, title])).toEqual([[null, "run 7"]]);
  });
});

describe("incomingLinks", () => {
  it("lists the documents that link here, once per role, and not itself", () => {
    const edge = (source: string, role: Edge.role) => ({
      source,
      target: claim.relPath,
      role,
      kind: Edge.kind.DOCUMENT,
    });
    const links = incomingLinks(
      {
        nodes: [claim, paper],
        edges: [
          edge(paper.relPath, Edge.role.CONTRADICTS),
          edge(paper.relPath, Edge.role.CONTRADICTS),
          edge(claim.relPath, Edge.role.REFERENCES),
        ],
      },
      claim.relPath,
    );
    expect(links.map(({ role, title }) => [role, title])).toEqual([
      ["Contradicted by", "Size dependence"],
    ]);
  });
});

describe("openingParagraph", () => {
  it("skips the title, comments and the list of relations", () => {
    expect(openingParagraph("# T\n\n<!-- a\n\nb -->\n\nTen runs\nagree.\n\nMore.")).toBe(
      "Ten runs\nagree.",
    );
    expect(openingParagraph("# T\n\n- [@cites a.md](a.md)\n")).toBe("");
  });
});
