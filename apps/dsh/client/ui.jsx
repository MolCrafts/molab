// The few Fluent-style controls this panel needs, for the host's React 18.
// Colours, type and radii come from @molcrafts/ui-tokens; styles live in panel.css (`.ml-ui-*`).
import React, { useEffect, useId, useRef, useState } from 'react'
import {
  CheckmarkCircleFilled, Circle, CircleHint, DismissCircleFilled, ErrorCircle, SubtractCircleFilled,
} from './icons.js'

const TONES = {
  succeeded: 'completed', completed: 'completed', success: 'completed', cached: 'cached', skipped: 'cached', reused: 'cached',
  failed: 'failed', error: 'failed', running: 'running', finalizing: 'running', started: 'running',
  queued: 'queued', submitted: 'queued', cancelled: 'cancelled', canceled: 'cancelled', interrupted: 'cancelled',
}
const LABELS = {
  succeeded: 'Succeeded', completed: 'Succeeded', failed: 'Failed', running: 'Running', finalizing: 'Finalizing',
  queued: 'Queued', pending: 'Not started', cancelled: 'Cancelled', interrupted: 'Interrupted', cached: 'Reused', skipped: 'Skipped',
}

/** molab status → one of: completed, failed, running, queued, cancelled, cached, draft. */
export function tone(status) {
  return TONES[String(status ?? '').toLowerCase()] ?? 'draft'
}

export function statusLabel(status) {
  const key = String(status ?? '').toLowerCase()
  return LABELS[key] ?? (key ? key[0].toUpperCase() + key.slice(1) : 'Unknown')
}

export function Spinner({ label }) {
  return <span className="ml-ui-spinner" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
}

/** The status glyph: Fluent filled circles, and a spinner while running. */
export function Glyph({ status }) {
  const value = tone(status)
  if (value === 'running') return <span className="ml-glyph" data-tone="running"><Spinner label={statusLabel(status)} /></span>
  const Icon = { completed: CheckmarkCircleFilled, cached: CheckmarkCircleFilled, failed: DismissCircleFilled,
    cancelled: SubtractCircleFilled, queued: Circle }[value] ?? CircleHint
  return <Icon className="ml-glyph" data-tone={value} role="img" aria-label={statusLabel(status)} />
}

export function StatusBadge({ status }) {
  const value = tone(status)
  return <span className="ml-ui-badge" data-tone={value}>
    {value === 'running' ? <Spinner /> : <span className="ml-ui-dot" aria-hidden />}
    {statusLabel(status)}
  </span>
}

/** A thin bar for one percentage; decorative when the number is shown beside it. */
export function Meter({ value, status, label }) {
  const clamped = Math.max(0, Math.min(100, value))
  return <span className="ml-ui-meter" data-tone={status ? tone(status) : undefined}
    role={label ? 'meter' : undefined} aria-label={label} aria-valuenow={label ? Math.round(clamped) : undefined}
    aria-valuemin={label ? 0 : undefined} aria-valuemax={label ? 100 : undefined}>
    <span style={{ width: clamped + '%' }} />
  </span>
}

export function Callout({ children }) {
  return <div className="ml-ui-callout" role="alert"><ErrorCircle />{children}</div>
}

export function EmptyState({ title, description, action }) {
  return <div className="ml-ui-empty">
    <p className="ml-ui-empty-title">{title}</p>
    {description && <p>{description}</p>}
    {action}
  </div>
}

/** variant: primary | outline | subtle. Pass `href` for a link that opens molab. */
export function Button({ variant = 'subtle', href, children, ...props }) {
  const className = 'ml-ui-button'
  if (href) return <a className={className} data-variant={variant} href={href} target="_blank" rel="noreferrer" {...props}>{children}</a>
  return <button type="button" className={className} data-variant={variant} {...props}>{children}</button>
}

/** An icon button whose name is also its tooltip. */
export function IconAction({ icon, label, selected, href, ...props }) {
  const common = { className: 'ml-ui-icon', 'aria-label': label, title: label }
  if (href) return <a {...common} href={href} target="_blank" rel="noreferrer" {...props}>{icon}</a>
  return <button type="button" {...common} aria-pressed={selected} data-selected={selected ? '' : undefined} {...props}>{icon}</button>
}

/** A Fluent TabList: arrow keys move between tabs; `tabs` is [{ value, label }]. */
export function TabList({ tabs, value, onChange, label }) {
  const refs = useRef({})
  const move = (event, index) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!step) return
    const next = tabs[(index + step + tabs.length) % tabs.length].value
    onChange(next)
    refs.current[next]?.focus()
  }
  return <div className="ml-ui-tabs" role="tablist" aria-label={label}>
    {tabs.map((tab, index) => <button key={tab.value} ref={node => { refs.current[tab.value] = node }} type="button" role="tab"
      id={'ml-tab-' + tab.value} aria-controls={'ml-panel-' + tab.value} aria-selected={tab.value === value}
      tabIndex={tab.value === value ? 0 : -1} onClick={() => onChange(tab.value)} onKeyDown={event => move(event, index)}>
      {tab.label}
    </button>)}
  </div>
}

export function TabPanel({ value, children }) {
  return <div role="tabpanel" id={'ml-panel-' + value} aria-labelledby={'ml-tab-' + value}>{children}</div>
}

/** A menu button. `children(close)` renders MenuItem / MenuLabel / MenuDivider. */
export function Menu({ trigger, label, onOpen, children }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const list = useRef(null)
  const id = useId()
  const close = () => setOpen(false)
  useEffect(() => {
    if (!open) return
    onOpen?.()
    list.current?.querySelector('[role="menuitem"]:not([aria-disabled])')?.focus()
    const outside = event => { if (!root.current?.contains(event.target)) close() }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  const keys = event => {
    if (event.key === 'Escape') { close(); root.current?.querySelector('[aria-haspopup]')?.focus(); return }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const items = [...list.current.querySelectorAll('[role="menuitem"]:not([aria-disabled])')]
    const at = items.indexOf(document.activeElement)
    items[(at + step + items.length) % items.length]?.focus()
  }
  return <div className="ml-ui-menu-root" ref={root}>
    <button type="button" className="ml-ui-menu-trigger" aria-label={label} aria-haspopup="menu" aria-expanded={open}
      aria-controls={open ? id : undefined} onClick={() => setOpen(value => !value)}>{trigger}</button>
    {open && <div className="ml-ui-menu" role="menu" id={id} ref={list} onKeyDown={keys}>{children(close)}</div>}
  </div>
}

export function MenuItem({ onSelect, href, disabled, children }) {
  const props = { role: 'menuitem', tabIndex: -1, className: 'ml-ui-menu-item', 'aria-disabled': disabled || undefined }
  if (href) return <a {...props} href={href} target="_blank" rel="noreferrer" onClick={onSelect}>{children}</a>
  return <div {...props} onClick={disabled ? undefined : onSelect}
    onKeyDown={event => { if (!disabled && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onSelect?.() } }}>
    {children}
  </div>
}

export function MenuLabel({ children }) {
  return <div className="ml-ui-menu-label" role="presentation">{children}</div>
}

export function MenuDivider() {
  return <div className="ml-ui-menu-divider" role="separator" />
}
