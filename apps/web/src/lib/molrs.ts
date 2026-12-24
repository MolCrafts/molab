/**
 * The app's single import face for `@molcrafts/molwasm`.
 *
 * Two reasons it exists rather than each plugin importing the package:
 *
 * 1. **One WASM instance.** The module is stateful and multi-megabyte; two
 *    import paths mean two instances in the bundle.
 * 2. **No plugin depends on another.** molvis reaches the binding for
 *    structures, molplot reaches it for solver logs. Routing either through
 *    the other's package would make a chart product depend on a 3D viewer.
 *
 * The package is imported on first use, so a page that reads no solver log
 * never downloads it.
 */

export interface ThermoTable {
  /** Position of the `run` block in the log. A restart appends rather than
   * resets, so this separates one continuation from the next. */
  runIndex: number;
  /** Column names exactly as the solver printed them (`Step`, `Temp`, …). */
  columns: string[];
  /** Row-major values, one inner array per thermo row. */
  rows: number[][];
}

interface LammpsThermo {
  columns: string[];
  rows: number[][];
}

interface LammpsRun {
  index: number;
  thermo?: LammpsThermo;
}

/** The part of `readLammpsLog`'s result read here (the binding types it `any`). */
interface LammpsLog {
  runs: LammpsRun[];
}

let loading: Promise<typeof import("@molcrafts/molwasm")> | null = null;

const loadMolwasm = (): Promise<typeof import("@molcrafts/molwasm")> => {
  loading ??= import("@molcrafts/molwasm");
  return loading;
};

/**
 * Parse a LAMMPS log's thermo tables in the browser.
 *
 * `readLammpsLog` returns one record per run. Tables are the runs that
 * printed thermo, keyed by that run's index.
 */
export const readLammpsLogThermo = async (text: string): Promise<ThermoTable[]> => {
  const { readLammpsLog } = await loadMolwasm();
  const log: LammpsLog = readLammpsLog(text);
  return log.runs.flatMap((run) =>
    run.thermo ? [{ runIndex: run.index, columns: run.thermo.columns, rows: run.thermo.rows }] : [],
  );
};
