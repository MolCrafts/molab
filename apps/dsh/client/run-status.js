import { statusSpec, submissionLabel, statusColor } from '../../web/src/app/status/vocabulary.ts'

export function runStatus(status) {
  const state = statusSpec(status)
  return {
    label: submissionLabel(status),
    color: state.badgeColor,
    icon: state.glyph,
    ink: statusColor(state.tone),
  }
}
