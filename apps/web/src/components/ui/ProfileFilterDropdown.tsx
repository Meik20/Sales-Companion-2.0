'use client'

import { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Check, Search, X } from 'lucide-react'

export interface ProfileFilterOption {
  id: string
  label: string
  /** Badge secondaire (ex. Segment / Zone ou alerte retard) */
  badge?: string | null
  /** Information complémentaire alignée à droite (ex. "12 opportunités") */
  meta?: string | null
  /** Style d'alerte sur le badge (ex. relances en retard) */
  hasAlert?: boolean
}

interface ProfileFilterDropdownProps {
  options: ProfileFilterOption[]
  value: string | undefined
  onChange: (id: string | undefined) => void
  placeholder: string
  searchPlaceholder?: string
  emptyLabel?: string
  minWidth?: number
}

/**
 * Sélecteur déroulant 100 % opaque (Règle UI §8) pour filtrer par profil
 * (Coordinateur, Superviseur ou Commercial) avec recherche intégrée dès > 5 entrées.
 */
export function ProfileFilterDropdown({
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder = 'Rechercher…',
  emptyLabel = 'Aucun résultat',
  minWidth = 220
}: ProfileFilterDropdownProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [mounted, setMounted] = useState(false)
  const [menuPos, setMenuPos] = useState<{
    top?: number
    bottom?: number
    left: number
    width: number
    listMaxHeight: number
  } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setMounted(true)
  }, [])

  const updateMenuPosition = useCallback(() => {
    if (!containerRef.current || typeof window === 'undefined') return
    const rect = containerRef.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const menuWidth = Math.min(Math.max(minWidth, 270, rect.width), Math.min(360, vw - 16))
    const left = Math.max(8, Math.min(rect.left, vw - menuWidth - 8))
    const spaceBelow = vh - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const openAbove = spaceBelow < 180 && spaceAbove > spaceBelow
    const availableHeight = openAbove ? spaceAbove : spaceBelow
    const listMaxHeight = Math.max(120, Math.min(260, availableHeight - 54))
    setMenuPos({
      top: openAbove ? undefined : rect.bottom + 6,
      bottom: openAbove ? vh - rect.top + 6 : undefined,
      left,
      width: menuWidth,
      listMaxHeight
    })
  }, [minWidth])

  const selectedOption = useMemo(
    () => options.find((opt) => opt.id === value) ?? null,
    [options, value]
  )

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.badge && opt.badge.toLowerCase().includes(q)) ||
        (opt.meta && opt.meta.toLowerCase().includes(q))
    )
  }, [options, query])

  useEffect(() => {
    if (!open) return
    updateMenuPosition()
    const handleOutsideClick = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (containerRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', updateMenuPosition)
    window.addEventListener('scroll', updateMenuPosition, true)
    return () => {
      document.removeEventListener('pointerdown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', updateMenuPosition)
      window.removeEventListener('scroll', updateMenuPosition, true)
    }
  }, [open, updateMenuPosition])

  useEffect(() => {
    if (open && options.length > 5) {
      const id = window.setTimeout(() => searchInputRef.current?.focus(), 20)
      return () => window.clearTimeout(id)
    }
    if (!open) {
      setQuery('')
    }
  }, [open, options.length])

  const isSelected = Boolean(selectedOption)

  return (
    <div ref={containerRef} style={{ position: 'relative', flexShrink: 0 }}>
      <button
        type="button"
        data-compact-btn="true"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        style={{
          height: 34,
          minWidth,
          maxWidth: '100%',
          padding: '0 12px',
          borderRadius: 20,
          border: isSelected
            ? '1px solid var(--primary)'
            : '1px solid var(--border)',
          background: isSelected
            ? 'var(--primary)'
            : 'var(--secondary)',
          color: isSelected
            ? '#ffffff'
            : 'var(--foreground)',
          fontSize: 12,
          fontWeight: 600,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          transition: 'all 150ms ease',
          outline: 'none'
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            minWidth: 0,
            overflow: 'hidden'
          }}
        >
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          {selectedOption?.badge && (
            <span
              style={{
                fontSize: 10.5,
                padding: '1px 7px',
                borderRadius: 12,
                background: 'rgba(255,255,255,0.2)',
                color: '#ffffff',
                fontWeight: 600,
                whiteSpace: 'nowrap',
                flexShrink: 0
              }}
            >
              {selectedOption.badge}
            </span>
          )}
        </span>
        <ChevronDown
          size={14}
          style={{
            flexShrink: 0,
            opacity: isSelected ? 0.9 : 0.7,
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 150ms ease'
          }}
        />
      </button>

      {mounted && open && menuPos && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          style={{
            position: 'fixed',
            top: menuPos.top,
            bottom: menuPos.bottom,
            left: menuPos.left,
            width: menuPos.width,
            backgroundColor: 'var(--card)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.22)',
            zIndex: 9990,
            overflow: 'hidden',
            backdropFilter: 'none'
          }}
        >
          {options.length > 5 && (
            <div
              style={{
                padding: '8px 10px',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                backgroundColor: 'var(--card)'
              }}
            >
              <Search size={13} style={{ color: 'var(--muted-foreground, #94a3b8)', flexShrink: 0 }} />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                style={{
                  width: '100%',
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: 'var(--foreground, #f1f5f9)',
                  fontSize: 12
                }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--muted-foreground, #94a3b8)',
                    cursor: 'pointer',
                    padding: 2,
                    display: 'inline-flex',
                    alignItems: 'center'
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          )}

          <div
            style={{
              maxHeight: menuPos.listMaxHeight,
              overflowY: 'auto',
              padding: 4,
              backgroundColor: 'var(--card)'
            }}
          >
            {filteredOptions.length === 0 ? (
              <div
                style={{
                  padding: '12px 10px',
                  fontSize: 12,
                  color: 'var(--muted-foreground, #94a3b8)',
                  textAlign: 'center'
                }}
              >
                {emptyLabel}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const active = opt.id === value
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onChange(opt.id)
                      setOpen(false)
                    }}
                    className="hover:bg-secondary/80 transition-colors"
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: 'none',
                      backgroundColor: active ? 'rgba(47, 91, 234, 0.12)' : 'transparent',
                      color: active ? 'var(--primary)' : 'var(--foreground)',
                      fontSize: 12.5,
                      fontWeight: active ? 700 : 500,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8
                    }}
                  >
                    <span
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 7,
                        minWidth: 0,
                        flex: 1
                      }}
                    >
                      <span
                        style={{
                          width: 14,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}
                      >
                        {active && <Check size={13} />}
                      </span>
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {opt.label}
                      </span>
                    </span>

                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        flexShrink: 0
                      }}
                    >
                      {opt.meta && (
                        <span
                          style={{
                            fontSize: 11,
                            color: 'var(--muted-foreground, #94a3b8)',
                            fontWeight: 500,
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {opt.meta}
                        </span>
                      )}
                      {opt.badge && (
                        <span
                          style={{
                            fontSize: 10.5,
                            padding: '1px 7px',
                            borderRadius: 10,
                            background: opt.hasAlert
                              ? 'rgba(239, 68, 68, 0.14)'
                              : 'rgba(99, 102, 241, 0.12)',
                            color: opt.hasAlert
                              ? '#ef4444'
                              : 'var(--muted-foreground, #94a3b8)',
                            border: opt.hasAlert
                              ? '1px solid rgba(239, 68, 68, 0.25)'
                              : '1px solid var(--border, rgba(255,255,255,0.08))',
                            fontWeight: 600,
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {opt.badge}
                        </span>
                      )}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
