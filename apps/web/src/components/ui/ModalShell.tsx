'use client'

import React, { useEffect } from 'react'
import { X } from 'lucide-react'

export interface ModalShellProps {
  isOpen: boolean
  onClose: () => void
  title?: React.ReactNode
  icon?: React.ReactNode
  maxWidthClass?: string
  closeDisabled?: boolean
  children: React.ReactNode
}

/**
 * Enveloppe modale canonique 100 % opaque conforme à la Règle 8 d'AGENTS.md.
 */
export function ModalShell({
  isOpen,
  onClose,
  title,
  icon,
  maxWidthClass = 'max-w-lg',
  closeDisabled = false,
  children
}: ModalShellProps) {
  useEffect(() => {
    if (!isOpen) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !closeDisabled) onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isOpen, closeDisabled, onClose])

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={() => {
        if (!closeDisabled) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-elevation-3`}
        style={{ backgroundColor: 'var(--card)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {title ? (
          <div className="flex items-center justify-between gap-3 border-b border-border pb-3 mb-3.5">
            <div className="flex items-center gap-2 min-w-0">
              {icon ? <span className="shrink-0">{icon}</span> : null}
              <div className="font-heading text-[15px] font-semibold text-foreground truncate">
                {title}
              </div>
            </div>
            <button
              type="button"
              data-compact-btn="true"
              disabled={closeDisabled}
              onClick={onClose}
              className="rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer disabled:opacity-50"
              aria-label="Fermer"
            >
              <X size={16} />
            </button>
          </div>
        ) : null}
        {children}
      </div>
    </div>
  )
}
