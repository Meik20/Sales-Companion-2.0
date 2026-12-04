// ─── LoadingState ─────────────────────────────────────────────────────────────

import React from 'react'
import Link from 'next/link'
import { useTranslation } from '@/providers/I18nProvider'
import { Button } from '@/components/ui/Button'
import { Inbox, AlertTriangle } from 'lucide-react'
import { InfoTooltip } from '@/components/ui/InfoTooltip'
import { BrandedSplash } from '@/components/feedback/BrandedSplash'

export { BrandedSplash }

type LoadingVariant = 'list' | 'cards' | 'table' | 'compact'

type LoadingProps = {
  title?: string
  description?: string
  variant?: LoadingVariant
  rows?: number
}

export function LoadingState({
  title,
  description,
  variant = 'list',
  rows = 4
}: LoadingProps) {
  const ariaLabel = title
    ? description
      ? `${title} — ${description}`
      : title
    : description || 'Sales Companion 2.0'

  if (variant === 'cards') {
    return (
      <div role="status" aria-busy="true" aria-label={ariaLabel} className="space-y-4 animate-pulse">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-border/60 bg-card p-4 space-y-3"
              style={{ animationDelay: `${idx * 60}ms` }}
            >
              <div className="flex items-center justify-between">
                <div className="h-3 w-24 rounded-full bg-secondary" />
                <div className="h-7 w-7 rounded-lg bg-secondary/80" />
              </div>
              <div className="h-6 w-28 rounded-full bg-secondary" />
              <div className="h-2.5 w-32 rounded-full bg-secondary/70" />
            </div>
          ))}
        </div>
        <div className="rounded-2xl border border-border/60 bg-card p-5 space-y-3">
          <div className="h-4 w-44 rounded-full bg-secondary" />
          <div className="h-36 w-full rounded-xl bg-secondary/60" />
        </div>
      </div>
    )
  }

  if (variant === 'table') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={ariaLabel}
        className="overflow-hidden rounded-xl border border-border/60 bg-card animate-pulse"
      >
        <div className="grid grid-cols-4 gap-3 border-b border-border/60 px-4 py-3">
          <div className="h-3 w-28 rounded-full bg-secondary" />
          <div className="h-3 w-20 rounded-full bg-secondary/80" />
          <div className="h-3 w-24 rounded-full bg-secondary/80" />
          <div className="ml-auto h-3 w-16 rounded-full bg-secondary/70" />
        </div>
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className="grid grid-cols-4 items-center gap-3 border-b border-border/50 px-4 py-3.5 last:border-b-0"
          >
            <div className="space-y-1.5">
              <div className="h-3.5 w-4/5 rounded-full bg-secondary" />
              <div className="h-2.5 w-1/2 rounded-full bg-secondary/70" />
            </div>
            <div className="h-3 w-2/3 rounded-full bg-secondary/80" />
            <div className="h-5 w-20 rounded-full bg-secondary/75" />
            <div className="ml-auto h-7 w-16 rounded-lg bg-secondary" />
          </div>
        ))}
      </div>
    )
  }

  if (variant === 'compact') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={ariaLabel}
        className="space-y-2.5 py-2 animate-pulse"
      >
        {Array.from({ length: Math.min(rows, 3) }).map((_, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-secondary/40 px-3.5 py-2.5"
          >
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="h-3 w-3/5 rounded-full bg-secondary" />
              <div className="h-2.5 w-2/5 rounded-full bg-secondary/75" />
            </div>
            <div className="h-5 w-14 shrink-0 rounded-full bg-secondary/80" />
          </div>
        ))}
      </div>
    )
  }

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={ariaLabel}
      className="space-y-2.5 py-1 animate-pulse"
    >
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-card/80 px-4 py-3.5"
          style={{ animationDelay: `${idx * 55}ms` }}
        >
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-3.5 w-3/5 max-w-[240px] rounded-full bg-secondary" />
            <div className="h-2.5 w-2/5 max-w-[160px] rounded-full bg-secondary/75" />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="h-6 w-16 rounded-full bg-secondary/80" />
            <div className="h-7 w-7 rounded-lg bg-secondary/70" />
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── EmptyState ───────────────────────────────────────────────────────────────

export type EmptyStateAction = {
  label: string
  onClick?: () => void
  href?: string
  icon?: React.ReactNode
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost'
}

function isActionObject(action: unknown): action is EmptyStateAction {
  return typeof action === 'object' && action !== null && 'label' in action
}

type EmptyProps = {
  title: string
  description?: string
  icon?: string | React.ReactNode
  illustration?: string
  illustrationAlt?: string
  illustrationSize?: 'sm' | 'md' | 'lg'
  action?: EmptyStateAction | React.ReactNode
  secondaryAction?: EmptyStateAction | React.ReactNode
  children?: React.ReactNode
  className?: string
}

export function EmptyState({
  title,
  description,
  icon = <Inbox size={36} strokeWidth={1.5} className="mb-1 text-muted-foreground/60" />,
  illustration,
  illustrationAlt,
  illustrationSize = 'md',
  action,
  secondaryAction,
  children,
  className = ''
}: EmptyProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-2.5 px-6 py-8 text-center text-muted-foreground ${className}`}
    >
      {illustration ? (
        <div className="relative mx-auto flex items-center justify-center mb-2 select-none">
          {/* Lueur d'ambiance en arrière-plan adaptée aux thèmes clair et sombre */}
          <div className="absolute inset-0 m-auto h-32 w-32 rounded-full bg-blue-500/10 blur-2xl dark:bg-blue-400/15 pointer-events-none" />
          <img
            src={illustration}
            alt={illustrationAlt || title}
            className={`relative z-10 w-auto object-contain transition-transform duration-300 hover:scale-[1.02] ${
              illustrationSize === 'sm'
                ? 'max-h-[120px]'
                : illustrationSize === 'lg'
                  ? 'max-h-[220px]'
                  : 'max-h-[175px]'
            }`}
            loading="lazy"
          />
        </div>
      ) : typeof icon === 'string' ? (
        <span className="text-[36px] mb-1">{icon}</span>
      ) : (
        icon
      )}

      <div className="flex items-center justify-center gap-1.5 flex-wrap">
        <p className="m-0 text-[16px] font-semibold tracking-tight text-foreground">{title}</p>
        {description ? (
          <InfoTooltip content={description} size={14} placement="top" />
        ) : null}
      </div>

      {/* Actions (CTA) */}
      {action || secondaryAction ? (
        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2.5">
          {React.isValidElement(action) ? (
            action
          ) : isActionObject(action) ? (
            action.href ? (
              <Link href={action.href}>
                <Button variant={action.variant || 'primary'} size="sm">
                  {action.icon}
                  {action.label}
                </Button>
              </Link>
            ) : (
              <Button variant={action.variant || 'primary'} size="sm" onClick={action.onClick}>
                {action.icon}
                {action.label}
              </Button>
            )
          ) : null}

          {React.isValidElement(secondaryAction) ? (
            secondaryAction
          ) : isActionObject(secondaryAction) ? (
            secondaryAction.href ? (
              <Link href={secondaryAction.href}>
                <Button variant={secondaryAction.variant || 'outline'} size="sm">
                  {secondaryAction.icon}
                  {secondaryAction.label}
                </Button>
              </Link>
            ) : (
              <Button
                variant={secondaryAction.variant || 'outline'}
                size="sm"
                onClick={secondaryAction.onClick}
              >
                {secondaryAction.icon}
                {secondaryAction.label}
              </Button>
            )
          ) : null}
        </div>
      ) : null}

      {children}
    </div>
  )
}

// ─── ErrorState ───────────────────────────────────────────────────────────────

type ErrorProps = {
  title?: string
  description?: string
  illustration?: string
  action?: EmptyStateAction | React.ReactNode
  onRetry?: () => void
  retryLabel?: string
  compact?: boolean
}

export function ErrorState({
  title,
  description,
  illustration,
  action,
  onRetry,
  retryLabel,
  compact = false
}: ErrorProps) {
  const { t } = useTranslation()
  const displayTitle = title ?? t('feedback.errorOccurred')

  if (!compact && illustration) {
    return (
      <EmptyState
        illustration={illustration}
        title={displayTitle}
        description={description}
        action={
          onRetry
            ? {
                label: retryLabel ?? t('common.retry' as any) ?? 'Réessayer',
                onClick: onRetry,
                variant: 'primary'
              }
            : action
        }
      />
    )
  }

  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/6 px-6 py-8 text-center">
      <AlertTriangle className="h-7 w-7 text-red-400" />
      <p className="m-0 font-semibold text-red-400">{displayTitle}</p>
      {description ? <p className="m-0 text-[13px] text-muted-foreground">{description}</p> : null}
      {onRetry ? (
        <div className="mt-2">
          <Button variant="outline" size="sm" onClick={onRetry}>
            {retryLabel ?? t('common.retry' as any) ?? 'Réessayer'}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
