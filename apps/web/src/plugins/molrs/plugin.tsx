import type { MolabPluginModule, PluginAPI } from "@molcrafts/molab-plugin";
import { registerMetricReaderContribution } from "@/lib/contribution-runtime";
import type {
  MetricReaderContribution,
  MetricReadRequest,
  MetricSourceInput,
} from "@/lib/contribution-types";
import { molrsCapabilities } from "@/lib/molrs";
import { parseOffThread } from "./parse-pool";

/**
 * The formats molrs owns, contributed to whoever is drawing.
 *
 * molplot registers nothing and parses nothing — it displays. molrs owns the
 * solver formats and reads them **in the browser via WASM**, so a chart comes
 * straight from `log.lammps` with no server-side conversion and no
 * intermediate file. Any other package contributes a format the same way, and
 * molplot treats it identically — molab's own WAL included.
 *
 * The LAMMPS reader is registered only when the installed WASM build actually
 * exports it: offering a format that then fails on click is worse than not
 * offering it at all.
 */

/** LAMMPS logs parse in WASM, off the page (`parse-pool.ts`). */
const readLammpsLog = (source: MetricSourceInput, request: MetricReadRequest) =>
  parseOffThread({
    kind: "lammps_log",
    path: source.path,
    text: source.text,
    revision: source.revision,
    request,
  });

/**
 * molab's own WAL: plain JSONL, no WASM needed, and no privilege for being
 * molab's — contributed like any other format.
 */
export const MLP_JSONL_READER: MetricReaderContribution = {
  id: "molrs:mlp-jsonl",
  pluginId: "molrs",
  format: "mlp_jsonl",
  label: "Molab metrics",
  patterns: ["**/*.mlp.jsonl"],
  tailable: true,
  claims: (text) => text.trimStart().startsWith("{"),
  // Off the page too: a long WAL is a JSON.parse per line.
  read: (source, request) =>
    parseOffThread({
      kind: "mlp_jsonl",
      path: source.path,
      text: source.text,
      revision: source.revision,
      request,
    }),
};

export const LAMMPS_LOG_READER: MetricReaderContribution = {
  id: "molrs:lammps-log",
  // Stamped explicitly: this one registers after `activate` has returned, so
  // there is no active-plugin window left to inherit from.
  pluginId: "molrs",
  format: "lammps_log",
  label: "LAMMPS log",
  // Narrow on purpose: `*.out` / `*.txt` would light up an empty chart on
  // every unrelated file. The content check has the final say.
  patterns: ["**/log.lammps", "**/*.lammps", "**/lammps*.log", "**/lammps*.out"],
  priority: 10,
  claims: (text) => text.includes("Per MPI rank memory allocation"),
  read: readLammpsLog,
};

const molrsPlugin: MolabPluginModule = {
  id: "molrs",
  name: "MolRS formats",
  version: "1.0.0",
  description: "Reads solver logs and metric files in the browser via WASM.",
  activate: (_api: PluginAPI) => {
    registerMetricReaderContribution(MLP_JSONL_READER);

    void molrsCapabilities().then((capabilities) => {
      if (!capabilities.lammpsLog) {
        return;
      }
      registerMetricReaderContribution(LAMMPS_LOG_READER);
    });
  },
};

export default molrsPlugin;
