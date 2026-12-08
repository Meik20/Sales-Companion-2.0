'use client'

import React from 'react'

export interface KpiStripItem {
  label: string
  value: React.ReactNode
  hint?: string
  icon?: React.ReactNode
  /** Couleur CSS tokenisée du chiffre (ex: 'var(--pipeline-concluded-color)') */
  valueColor?: string
}

export interface KpiStripProps {
  items: KpiStripItem[]
  className?: string
}

export function KpiStrip({ items, className = '' }: KpiStripProps) {
  return (
    <div
      className={`grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-border bg-card shadow-elevation-1 divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden ${className}`}
    >
      {items.map((item) => (
        <div key={item.label} className="px-4 py-3 flex flex-col gap-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
              {item.label}
            </span>
            {item.icon ? (
              <span className="text-muted-foreground/80 shrink-0">{item.icon}</span>
            ) : null}
          </div>
          <div
            className="font-heading text-[22px] font-bold tracking-tight tabular-nums leading-tight"
            style={{ color: item.valueColor || 'var(--foreground)' }}
          >
            {item.value}
          </div>
          {item.hint ? (
            <span className="text-[11px] text-muted-foreground truncate">{item.hint}</span>
          ) : null}
        </div>
      ))}
    </div>
  )
}
