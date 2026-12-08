'use client'

import React from 'react'

export interface SegmentedOption<T extends string> {
  id: T
  label: string
  icon?: React.ReactNode
  badge?: number | string
}

export interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className = ''
}: SegmentedControlProps<T>) {
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {options.map((opt) => {
        const isActive = opt.id === value
        const showBadge = opt.badge !== undefined && opt.badge !== null && opt.badge !== 0
        return (
          <button
            key={opt.id}
            type="button"
            data-compact-btn="true"
            onClick={() => onChange(opt.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors cursor-pointer ${
              isActive
                ? 'border-[#2F5BEA] bg-[#2F5BEA] text-white shadow-xs'
                : 'border-border bg-card text-muted-foreground hover:text-foreground hover:bg-secondary/60'
            }`}
          >
            {opt.icon ? <span className="inline-flex shrink-0">{opt.icon}</span> : null}
            <span>{opt.label}</span>
            {showBadge && (
              <span
                className={`ml-0.5 rounded-full px-1.5 py-0 text-[10px] font-bold leading-4 ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-secondary text-muted-foreground'
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
