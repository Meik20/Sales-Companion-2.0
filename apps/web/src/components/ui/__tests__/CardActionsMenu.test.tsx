import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { CardActionsMenu } from '../CardActionsMenu'

describe('CardActionsMenu', () => {
  it('hides delete behind a contextual menu and requires confirmation before calling onDelete', () => {
    const onDelete = vi.fn()
    const onParentClick = vi.fn()

    render(
      <div onClick={onParentClick}>
        <CardActionsMenu onDelete={onDelete} itemName="Acme SARL" lang="fr" />
      </div>
    )

    // Delete button is NOT visible directly on the card
    expect(screen.queryByText('Supprimer')).not.toBeInTheDocument()

    // Click ⋮ trigger (does not propagate to card click)
    const trigger = screen.getByRole('button', { name: /plus d’actions/i })
    fireEvent.click(trigger)
    expect(onParentClick).not.toHaveBeenCalled()

    // Menu opens with Supprimer option
    const menuDelete = screen.getByRole('menuitem', { name: /supprimer/i })
    fireEvent.click(menuDelete)

    // Still NOT deleted — ConfirmDialog must appear first
    expect(onDelete).not.toHaveBeenCalled()
    expect(screen.getByText('Confirmer la suppression')).toBeInTheDocument()
    expect(screen.getByText('Acme SARL')).toBeInTheDocument()

    // Confirm deletion
    const confirmBtn = screen.getByRole('button', { name: 'Supprimer' })
    fireEvent.click(confirmBtn)
    expect(onDelete).toHaveBeenCalledTimes(1)
  })

  it('cancels deletion cleanly when user clicks Annuler', () => {
    const onDelete = vi.fn()
    render(<CardActionsMenu onDelete={onDelete} itemName="Test Corp" lang="fr" />)

    fireEvent.click(screen.getByRole('button', { name: /plus d’actions/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: /supprimer/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))

    expect(onDelete).not.toHaveBeenCalled()
  })
})
