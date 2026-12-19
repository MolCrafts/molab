import { statusSpec, toneColor } from '../../web/src/app/status/vocabulary.ts'

export function runStatus(status) {
  const state = statusSpec(status)
  return {
    label: state.word,
    color: state.badgeColor,
    icon: state.glyph,
    ink: toneColor(state.tone),
  }
}
