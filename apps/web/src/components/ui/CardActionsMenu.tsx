'use client'

import React, { useState, useRef, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { MoreVertical, Trash2, Loader2 } from 'lucide-react'
import { ConfirmDialog } from './ConfirmDialog'

export interface CardActionItem {
  label: string
  icon?: React.ReactNode
  onClick: () => void
  disabled?: boolean
}

export interface CardActionsMenuProps {
  /** Callback exécuté après confirmation (ou immédiatement si skipBuiltInConfirm = true) */
  onDelete: () => void | Promise<void>
  /** Nom de l'élément affiché dans la boîte de confirmation */
  itemName?: string
  /** Libellé du bouton de suppression dans le menu */
  deleteLabel?: string
  /** Titre personnalisé pour la modale de confirmation */
  confirmTitle?: string
  /** Description personnalisée pour la modale de confirmation */
  confirmDescription?: React.ReactNode
  /** Indique une suppression en cours */
  isDeleting?: boolean
  /** Désactive le bouton d'ouverture du menu */
  disabled?: boolean
  /** Utiliser uniquement si le composant parent gère déjà son propre ConfirmDialog */
  skipBuiltInConfirm?: boolean
  /** Actions supplémentaires affichées au-dessus du séparateur de suppression */
  extraActions?: CardActionItem[]
  /** Langue active ('fr' | 'en') */
  lang?: 'fr' | 'en'
  /** Label d'accessibilité du bouton ⋮ */
  ariaLabel?: string
}

/**
 * Menu contextuel canonique (⋮) pour cartes et lignes de tableaux.
 * - Masque l'action destructive de suppression derrière un menu 100% opaque (Règle 8).
 * - Exige par défaut une confirmation modale (<ConfirmDialog variant="danger" />) avant toute suppression.
 * - Rendu via Portal pour ne jamais être tronqué par un parent overflow:hidden.
 */
export function CardActionsMenu({
  onDelete,
  itemName,
  deleteLabel,
  confirmTitle,
  confirmDescription,
  isDeleting = false,
  disabled = false,
  skipBuiltInConfirm = false,
  extraActions,
  lang = 'fr',
  ariaLabel
}: CardActionsMenuProps) {
  const [open, setOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [coords, setCoords] = useState<{ top: number; left: number; openUp: boolean }>({
    top: 0,
    left: 0,
    openUp: false
  })

  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setMounted(true)
  }, [])

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const menuWidth = 176
    const estimatedHeight = 52 + (extraActions?.length ?? 0) * 38
    const openUp = window.innerHeight - rect.bottom < estimatedHeight + 16 && rect.top > estimatedHeight + 16
    const top = openUp ? rect.top - 4 : rect.bottom + 4
    const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8))
    setCoords({ top, left, openUp })
  }, [extraActions?.length])

  useEffect(() => {
    if (!open) return
    updatePosition()

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false)
      }
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }

    const handleScrollOrResize = () => {
      setOpen(false)
    }

    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleKey)
    window.addEventListener('resize', handleScrollOrResize)
    window.addEventListener('scroll', handleScrollOrResize, true)

    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleKey)
      window.removeEventListener('resize', handleScrollOrResize)
      window.removeEventListener('scroll', handleScrollOrResize, true)
    }
  }, [open, updatePosition])

  const resolvedDeleteLabel = deleteLabel ?? (lang === 'en' ? 'Delete' : 'Supprimer')
  const resolvedAriaLabel = ariaLabel ?? (lang === 'en' ? 'More actions' : 'Plus d’actions')
  const resolvedConfirmTitle =
    confirmTitle ??
    (lang === 'en' ? 'Confirm deletion' : 'Confirmer la suppression')
  const resolvedConfirmDescription =
    confirmDescription ??
    (itemName ? (
      <span>
        {lang === 'en'
          ? 'Are you sure you want to permanently delete '
          : 'Voulez-vous vraiment supprimer définitivement '}
        <strong>{itemName}</strong> ?
      </span>
    ) : lang === 'en' ? (
      'This action is irreversible.'
    ) : (
      'Cette action est irréversible.'
    ))

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    setOpen(false)
    if (skipBuiltInConfirm) {
      void onDelete()
    } else {
      setConfirmOpen(true)
    }
  }

  const handleConfirmDelete = async () => {
    await onDelete()
    setConfirmOpen(false)
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || isDeleting}
        aria-label={resolvedAriaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        title={resolvedAriaLabel}
        onClick={(e) => {
          e.stopPropagation()
          if (!disabled && !isDeleting) {
            setOpen((prev) => !prev)
          }
        }}
        className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-secondary hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isDeleting ? (
          <Loader2 size={14} className="animate-spin" />
        ) : (
          <MoreVertical size={15} />
        )}
      </button>

      {mounted &&
        open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              transform: coords.openUp ? 'translateY(-100%)' : 'none',
              width: 176,
              zIndex: 9990,
              backgroundColor: 'var(--card, #ffffff)',
              border: '1px solid var(--border, #e2e8f0)',
              borderRadius: 10,
              boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.25), 0 4px 10px -2px rgba(0, 0, 0, 0.12)',
              padding: 4
            }}
          >
            {extraActions && extraActions.length > 0 && (
              <>
                {extraActions.map((act, idx) => (
                  <button
                    key={idx}
                    type="button"
                    role="menuitem"
                    disabled={act.disabled}
                    onClick={(e) => {
                      e.stopPropagation()
                      setOpen(false)
                      act.onClick()
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {act.icon}
                    <span>{act.label}</span>
                  </button>
                ))}
                <div
                  style={{
                    height: 1,
                    backgroundColor: 'var(--border, #e2e8f0)',
                    margin: '4px 4px'
                  }}
                />
              </>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={handleDeleteClick}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-red-500 transition-colors hover:bg-red-500/10"
            >
              <Trash2 size={13} />
              <span>{resolvedDeleteLabel}</span>
            </button>
          </div>,
          document.body
        )}

      {!skipBuiltInConfirm && (
        <ConfirmDialog
          isOpen={confirmOpen}
          title={resolvedConfirmTitle}
          description={resolvedConfirmDescription}
          confirmText={resolvedDeleteLabel}
          cancelText={lang === 'en' ? 'Cancel' : 'Annuler'}
          variant="danger"
          isLoading={isDeleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => {
            if (!isDeleting) setConfirmOpen(false)
          }}
        />
      )}
    </>
  )
}
