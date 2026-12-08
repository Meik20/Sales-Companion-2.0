// ─── Badge ───────────────────────────────────────────────────────────────────

import { CSSProperties, PropsWithChildren, ReactNode } from 'react'
import { InfoTooltip } from './InfoTooltip'

type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'info' | 'gold'

type BadgeProps = {
  children: ReactNode
  variant?: BadgeVariant
  className?: string
  style?: CSSProperties
  dot?: boolean
  ping?: boolean
}

const badgeStyles: Record<BadgeVariant, CSSProperties> = {
  default: {
    background: 'var(--secondary)',
    color: 'var(--muted-foreground)',
    border: '1px solid var(--border)'
  },
  success: {
    background: 'var(--pipeline-concluded-bg, rgba(52, 168, 83, 0.12))',
    color: 'var(--pipeline-concluded-color, #047857)',
    border: '1px solid var(--pipeline-concluded-border, rgba(52, 168, 83, 0.25))'
  },
  warning: {
    background: 'rgba(251, 188, 4, 0.15)',
    color: 'var(--google-yellow-700, #d97706)',
    border: '1px solid rgba(251, 188, 4, 0.3)'
  },
  danger: {
    background: 'rgba(234, 67, 53, 0.12)',
    color: 'var(--google-red-600, #dc2626)',
    border: '1px solid rgba(234, 67, 53, 0.25)'
  },
  info: {
    background: 'rgba(66, 133, 244, 0.12)',
    color: 'var(--primary)',
    border: '1px solid rgba(66, 133, 244, 0.25)'
  },
  gold: {
    background: 'rgba(245, 166, 35, 0.15)',
    color: '#d97706',
    border: '1px solid rgba(245, 166, 35, 0.3)'
  }
}

export function Badge({
  children,
  variant = 'default',
  className = '',
  style,
  dot = false,
  ping = false
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold tracking-wide transition-all shadow-elevation-0 ${className}`}
      style={{
        ...badgeStyles[variant],
        ...style
      }}
    >
      {dot && (
        <span className="relative flex h-2 w-2">
          {ping && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-500 opacity-75" />
          )}
          <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-600" />
        </span>
      )}
      {children}
    </span>
  )
}

/** Composant Pilule Badge style Landing Hero ("Workspace Commercial") */
export function PillBadge({
  children,
  ping = true,
  className = ''
}: {
  children: ReactNode
  ping?: boolean
  className?: string
}) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border border-border/80 bg-card px-3.5 py-1 text-xs font-medium text-muted-foreground shadow-elevation-1 hover:border-primary/40 hover:shadow-elevation-2 transition-all duration-200 ${className}`}
    >
      <span className="relative flex h-2 w-2">
        {ping && (
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
        )}
        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600" />
      </span>
      {children}
    </span>
  )
}

// ─── Card ────────────────────────────────────────────────────────────────────

export function Card({
  children,
  className = '',
  style
}: PropsWithChildren<{ className?: string; style?: CSSProperties }>) {
  return (
    <div
      className={`bg-card border border-border/80 rounded-xl p-5 shadow-elevation-1 transition-all duration-200 ease-smooth hover:shadow-elevation-2 hover:-translate-y-0.5 ${className}`}
      style={style}
    >
      {children}
    </div>
  )
}

/** Carte dépolie style Glassmorphism avec flou d'arrière-plan */
export function GlassCard({
  children,
  className = '',
  style
}: PropsWithChildren<{ className?: string; style?: CSSProperties }>) {
  return (
    <div
      className={`bg-card border border-border/60 rounded-xl p-5 shadow-elevation-1 hover:border-primary/30 hover:shadow-elevation-2 hover:-translate-y-0.5 transition-all duration-200 ease-smooth ${className}`}
      style={style}
    >
      {children}
    </div>
  )
}

// ─── Panel ───────────────────────────────────────────────────────────────────

type PanelProps = PropsWithChildren<{ padded?: boolean; style?: CSSProperties; className?: string }>

export function Panel({ children, padded = true, style, className = '' }: PanelProps) {
  return (
    <div
      className={`rounded-xl border border-border bg-card shadow-elevation-1 transition-all duration-150 ease-smooth ${
        padded ? 'p-4' : ''
      } ${className}`}
      style={style}
    >
      {children}
    </div>
  )
}

// ─── Stack ───────────────────────────────────────────────────────────────────

type StackProps = PropsWithChildren<{ gap?: number }>

export function Stack({ children, gap = 12 }: StackProps) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap }}>{children}</div>
}

// ─── DataCard ────────────────────────────────────────────────────────────────

type DataCardProps = PropsWithChildren<{
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  style?: CSSProperties
}>

export function DataCard({ title, subtitle, actions, children, style }: DataCardProps) {
  const isCountBadge =
    typeof subtitle === 'string' &&
    (/^\d/.test(subtitle.trim()) || (subtitle.length <= 25 && !subtitle.includes('.')))

  const hasHeader = Boolean(title || subtitle || actions)

  return (
    <Panel style={style}>
      <Stack gap={14}>
        {hasHeader && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              {title ? (
                <h2 className="m-0 font-heading text-[14.5px] font-semibold tracking-tight text-foreground">
                  {title}
                </h2>
              ) : null}
              {subtitle ? (
                isCountBadge ? (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 500,
                      color: 'var(--muted-foreground)',
                      background: 'var(--secondary)',
                      border: '1px solid var(--border)',
                      padding: '1px 7px',
                      borderRadius: 10
                    }}
                  >
                    {subtitle}
                  </span>
                ) : (
                  <InfoTooltip content={subtitle} size={13} placement="right" />
                )
              ) : null}
            </div>
            {actions ? <div>{actions}</div> : null}
          </div>
        )}
        {children}
      </Stack>
    </Panel>
  )
}

// ─── MetricCard ──────────────────────────────────────────────────────────────

type MetricCardProps = {
  label: string
  value: React.ReactNode
  hint?: string
  accent?: boolean
  hintColor?: string
  valueColor?: string
  children?: React.ReactNode
  className?: string
}

export function MetricCard({
  label,
  value,
  hint,
  accent,
  hintColor,
  valueColor,
  children,
  className = ''
}: MetricCardProps) {
  return (
    <Panel className={`hover:shadow-elevation-2 hover:-translate-y-0.5 ${className}`}>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div
        className="mt-1.5 font-heading text-[26px] font-bold tracking-tight tabular-nums leading-tight"
        style={{
          color: valueColor ?? (accent ? 'var(--primary)' : 'var(--foreground)')
        }}
      >
        {value}
      </div>
      {hint ? (
        <div
          className="mt-1.5 text-[12px]"
          style={{ color: hintColor ?? 'var(--muted-foreground)' }}
        >
          {hint}
        </div>
      ) : null}
      {children}
    </Panel>
  )
}

// ─── StatsGrid ───────────────────────────────────────────────────────────────

export function StatsGrid({ children }: PropsWithChildren) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
        gap: 16
      }}
    >
      {children}
    </div>
  )
}

// ─── PageGrid ────────────────────────────────────────────────────────────────

export function PageGrid({ children }: PropsWithChildren) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>{children}</div>
}

export { ConfirmDialog } from './ConfirmDialog'
export type { ConfirmDialogProps, ConfirmDialogVariant } from './ConfirmDialog'
export { CardActionsMenu } from './CardActionsMenu'
export type { CardActionsMenuProps, CardActionItem } from './CardActionsMenu'
export { DeadlineBadge } from './DeadlineBadge'
export { ScOpportunityCard } from './ScOpportunityCard'
export type { ScOpportunityCardProps } from './ScOpportunityCard'
export { InitialsAvatar } from './InitialsAvatar'
export type { InitialsAvatarProps } from './InitialsAvatar'
export { SegmentedControl } from './SegmentedControl'
export type { SegmentedControlProps, SegmentedOption } from './SegmentedControl'
export { KpiStrip } from './KpiStrip'
export type { KpiStripProps, KpiStripItem } from './KpiStrip'
export { ModalShell } from './ModalShell'
export type { ModalShellProps } from './ModalShell'
export { DataTableShell } from './DataTableShell'
export type { DataTableShellProps } from './DataTableShell'
