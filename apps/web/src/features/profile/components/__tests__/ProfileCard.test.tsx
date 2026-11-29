import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ProfileCard } from '../ProfileCard'

const mockUseCurrentUser = vi.fn()
const mockLang = vi.fn(() => 'fr' as 'fr' | 'en')

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams()
}))

vi.mock('@/hooks/useCurrentUser', () => ({
  useCurrentUser: () => mockUseCurrentUser()
}))

vi.mock('@/providers/I18nProvider', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    lang: mockLang()
  })
}))

vi.mock('@/hooks/useToast', () => ({
  useToast: () => ({ pushToast: vi.fn() })
}))

describe('ProfileCard — Distinction des 3 niveaux hiérarchiques', () => {
  beforeEach(() => {
    mockLang.mockReturnValue('fr')
  })

  it('affiche Superviseur (FR) / Supervisor (EN) pour un team_manager', () => {
    mockUseCurrentUser.mockReturnValue({
      loading: false,
      user: {
        uid: 'tm-1',
        name: 'Mbaye Moutono Felix',
        email: 'tm@company.com',
        role: 'manager',
        orgRole: 'team_manager',
        segment: 'SOHO',
        plan: 'enterprise',
        dailyUsed: 0,
        dailyLimit: 50,
        country: 'CM',
        getIdToken: vi.fn().mockResolvedValue('mock-token')
      }
    })

    const { rerender } = render(<ProfileCard />)
    expect(screen.getByText('Superviseur')).toBeInTheDocument()
    expect(screen.queryByText(/^Manager$/i)).toBeNull()

    mockLang.mockReturnValue('en')
    rerender(<ProfileCard />)
    expect(screen.getByText('Supervisor')).toBeInTheDocument()
    expect(screen.queryByText(/^Manager$/i)).toBeNull()
  })

  it('affiche Coordinateur (FR) / Coordinator (EN) pour un senior_manager', () => {
    mockUseCurrentUser.mockReturnValue({
      loading: false,
      user: {
        uid: 'sm-1',
        name: 'Ivan Kevin MBAYE EYOUM',
        email: 'sm@company.com',
        role: 'manager',
        orgRole: 'senior_manager',
        segment: 'SOHO',
        plan: 'enterprise',
        dailyUsed: 0,
        dailyLimit: 50,
        country: 'CM',
        getIdToken: vi.fn().mockResolvedValue('mock-token')
      }
    })

    const { rerender } = render(<ProfileCard />)
    expect(screen.getByText('Coordinateur')).toBeInTheDocument()
    expect(screen.queryByText(/^Manager$/i)).toBeNull()

    mockLang.mockReturnValue('en')
    rerender(<ProfileCard />)
    expect(screen.getByText('Coordinator')).toBeInTheDocument()
    expect(screen.queryByText(/^Manager$/i)).toBeNull()
  })

  it('affiche le customRoleLabel (ou Direction Générale) pour un executive', () => {
    mockUseCurrentUser.mockReturnValue({
      loading: false,
      user: {
        uid: 'exec-1',
        name: 'Direction',
        email: 'exec@company.com',
        role: 'manager',
        orgRole: 'executive',
        customRoleLabel: 'Directeur Général',
        segment: 'SOHO',
        plan: 'enterprise',
        dailyUsed: 1,
        dailyLimit: 50,
        country: 'CM',
        getIdToken: vi.fn().mockResolvedValue('mock-token')
      }
    })

    render(<ProfileCard />)
    expect(screen.getByText('Directeur Général')).toBeInTheDocument()
    expect(screen.queryByText(/^Manager$/i)).toBeNull()
  })
})
