/**
 * The one formatter (Foundations · Numbers and names). Every view prints
 * steps, values, durations, times, job ids and run labels through these
 * functions; nothing formats them by hand.
 */

export { attemptsSeconds, formatDuration, formatElapsed } from "./duration";
export { formatJobRange, jobIdsOf } from "./jobs";
export { formatMetricName, formatQuantity, isLogByDefault } from "./metric";
export {
  formatInteger,
  formatKeyedNumber,
  formatNumber,
  formatSignificant,
  formatSpread,
  formatStep,
  formatStepShort,
  formatValue,
  isIdentifierKey,
  shortHash,
  THIN_SPACE,
} from "./numbers";
export {
  buildRunLabel,
  buildTreeRowLabel,
  JOB_KEYS,
  type RunLabel,
  runJobId,
  SUBJECT_KEYS,
  sharedSystemPrefix,
} from "./runLabel";
export { formatClock, formatDate, formatDateTime, formatRelative, parseInstant } from "./time";
export { VALUE_TICK_EXPR } from "./vega";
