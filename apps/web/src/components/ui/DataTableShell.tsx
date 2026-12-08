'use client'

import React from 'react'

export interface DataTableShellProps {
  title?: React.ReactNode
  actions?: React.ReactNode
  emptyState?: React.ReactNode
  isEmpty?: boolean
  children: React.ReactNode
  className?: string
}

/**
 * Conteneur tabulaire/liste structuré : en-tête sobre, bordure 1px solid var(--border),
 * surface var(--card) et séparateurs verticaux propres sans boîtes imbriquées.
 */
export function DataTableShell({
  title,
  actions,
  emptyState,
  isEmpty = false,
  children,
  className = ''
}: DataTableShellProps) {
  return (
    <div
      className={`rounded-xl border border-border bg-card shadow-elevation-1 overflow-hidden ${className}`}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/30 px-4 py-2.5">
          <div className="text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
            {title}
          </div>
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </div>
      )}
      {isEmpty && emptyState ? emptyState : <div className="divide-y divide-border">{children}</div>}
    </div>
  )
}
