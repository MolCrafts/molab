import type { NoteDetailResponse } from "@/api/generated/models/NoteDetailResponse";
import { chartGroupOf } from "@/app/status/vocabulary";

type Phase = "waiting" | "partial" | "running" | "complete" | "failed" | "blocked";
export interface NodeProgress {
  phase: Phase;
  fraction: number;
  label: string;
}

function counted(done: number, total: number, unit: string, phase?: Phase): NodeProgress {
  return {
    phase: phase ?? (done === total ? "complete" : done ? "partial" : "waiting"),
    fraction: done / total,
    label: `${done}/${total} ${unit}`,
  };
}

/** Count Markdown task items; a fenced example is not part of a Goal's progress. */
function checklist(body: string) {
  let done = 0;
  let total = 0;
  let fence = "";
  for (const line of body.split(/\r?\n/)) {
    if (fence) {
      if (line.trim().startsWith(fence) && /^(`+|~+)$/.test(line.trim())) fence = "";
      continue;
    }
    const opening = /^\s*(`{3,}|~{3,})/.exec(line);
    if (opening) {
      fence = opening[1];
      continue;
    }
    const item = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\](?:\s|$)/.exec(line);
    if (item) {
      total++;
      if (item[1] !== " ") done++;
    }
  }
  return total ? counted(done, total, "checklist items complete") : undefined;
}

export function nodeProgress(
  doc: Pick<NoteDetailResponse, "cls" | "fields" | "body" | "cards">,
): NodeProgress | undefined {
  const fields = doc.fields ?? {};
  if (doc.cls === "Goal") return checklist(doc.body);
  if (doc.cls === "Todo" && Array.isArray(fields.items) && fields.items.length) {
    const states = fields.items.map((item) => item?.status ?? "open");
    const blocked = states.filter((s) => s === "blocked").length;
    const progress = counted(
      states.filter((s) => s === "done").length,
      states.length,
      "tasks complete",
      blocked ? "blocked" : undefined,
    );
    if (blocked) progress.label += ` · ${blocked} blocked`;
    return progress;
  }
  if (doc.cls === "Milestone") {
    const status = fields.status ?? "open";
    if (status === "met") return { phase: "complete", fraction: 1, label: "Milestone met" };
    if (status === "missed") return { phase: "failed", fraction: 0, label: "Milestone missed" };
    const critical = Array.isArray(fields.checks)
      ? fields.checks.filter((check) => check.critical !== false)
      : [];
    if (critical.length) {
      const passed = new Set(
        (fields.measurements ?? [])
          .filter((m: { passed: boolean }) => m.passed)
          .map((m: { check: string }) => m.check),
      );
      return counted(
        critical.filter((c) => passed.has(c.id)).length,
        critical.length,
        "required checks passed",
      );
    }
    return { phase: "waiting", fraction: 0, label: "Milestone open" };
  }
  const runs = new Map(
    (doc.cards ?? [])
      .filter((card) => card.kind === "run")
      .map((r) => [r.ref ?? r.id, chartGroupOf(r.status)]),
  );
  if (!runs.size) return undefined;
  const states = [...runs.values()];
  const done = states.filter((s) => s === "succeeded").length;
  const failed = states.includes("failed");
  const running = states.includes("running");
  const stopped = states.includes("interrupted") || states.includes("cancelled");
  const phase = failed ? "failed" : running ? "running" : stopped ? "blocked" : undefined;
  const progress = counted(done, states.length, "linked runs succeeded", phase);
  if (failed) progress.label += " · failed run";
  if (running) progress.label += " · running";
  if (stopped) progress.label += " · stopped run";
  if (states.includes("queued")) progress.label += " · queued";
  if (states.includes(null)) progress.label += " · status unavailable";
  return progress;
}
