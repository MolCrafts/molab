import { afterEach, expect, it, rs } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { editedBody } from "./doc/useDocDraft";
import { KnowledgeViewer } from "./KnowledgeViewer";
import { knowledgeKeys } from "./queries";

rs.mock("@/app/shell/useUnsavedEdits", () => ({ useUnsavedEdits: () => null }));

afterEach(cleanup);

it("renders the narrative and linked cards without role sigils", () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const relPath = "knowledges/transport.md";
  const note = { name: "Transport", cls: "Finding", relPath, tags: [], hostPath: "" };
  const narrative = "Ion mobility increased.\n";
  client.setQueryData(knowledgeKeys.list(), { notes: [note], references: [], total: 1 });
  client.setQueryData(knowledgeKeys.versions(relPath), { available: false });
  client.setQueryData(knowledgeKeys.backlinks(relPath), { backlinks: [] });
  client.setQueryData(knowledgeKeys.note(relPath), {
    ...note,
    narrative,
    body: `${narrative}- [@supports Claim](claim.md)\n- [@derived_from Data](molab:asset/a)\n`,
    relations: [
      { id: 0, target: "knowledges/claim.md", label: "Claim", role: "supports", kind: "document" },
      { id: 1, target: "molab:asset/a", label: "Data", role: "derived_from", kind: "ref" },
    ],
    cards: [{ kind: "asset", id: "a", title: "Measurements", ref: "molab:asset/a" }],
    fields: {},
    links: [],
  });
  const view = renderWorkbench(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <KnowledgeViewer
          selection={{ objectType: "knowledge", objectId: relPath }}
          snapshot={{
            projects: [],
            experiments: [],
            runs: [],
            assets: [],
            workflows: [],
            workspaces: [],
          }}
          inspectorTarget={{ kind: "object", objectType: "knowledge", objectId: relPath }}
          onInspectorTargetChange={() => {}}
          onRefresh={() => {}}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(view.getByRole("article").textContent).toContain("Ion mobility increased.");
  expect(view.getByText("Measurements")).toBeTruthy();
  expect(view.container.textContent).not.toMatch(/@|derived_from/);
  client.clear();
});

it("preserves the original relation bytes when saving a narrative edit", () => {
  const links = "- [@supports Evidence](./h.md)\n";
  const note = { narrative: "Original\n", body: `Original\n${links}` };
  expect(editedBody(note, "Changed")).toBe(`Changed\n${links}`);
  const html = {
    narrative: "<molab-markdown>\nOriginal\n</molab-markdown>\n",
    body: `<molab-markdown>\nOriginal\n${links}</molab-markdown>\n`,
  };
  expect(editedBody(html, html.narrative.replace("Original", "Changed"))).toBe(
    html.body.replace("Original", "Changed"),
  );
});
