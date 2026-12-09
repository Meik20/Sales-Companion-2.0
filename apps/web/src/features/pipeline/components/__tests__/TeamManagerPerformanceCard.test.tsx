import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TeamManagerPerformanceCard } from '../TeamManagerPerformanceCard'
import { getOrgMonthPeriod } from '@/lib/monthly-cycle'

const mockUseOrgReport = vi.fn()
const mockUseReportingData = vi.fn()

vi.mock('@/hooks/useProspectingCountry', () => ({
  useProspectingCountryDetails: () => ({ currency: 'XAF', code: 'CM' })
}))

vi.mock('../../hooks/useOrgReport', () => ({
  useOrgReport: (...args: unknown[]) => mockUseOrgReport(...args)
}))

vi.mock('@/features/reporting/hooks/useReportingData', () => ({
  useReportingData: (...args: unknown[]) => mockUseReportingData(...args)
}))

vi.mock('../OverdueFollowUpsDrawer', () => ({
  OverdueFollowUpsDrawer: () => null
}))

describe('TeamManagerPerformanceCard', () => {
  const activePeriod = getOrgMonthPeriod('CM')

  beforeEach(() => {
    vi.clearAllMocks()
    mockUseOrgReport.mockReturnValue({ data: undefined, isFetching: false })
    mockUseReportingData.mockReturnValue({ data: undefined, isFetching: false })
  })

  it('displays closed line count and realized revenue directly in Team Manager view even with zero active items', () => {
    mockUseReportingData.mockReturnValue({
      isFetching: false,
      data: {
        totalConclue: 4,
        totalRevenue: 2_500_000,
        overallConversionRate: 50,
        targets: {
          targetVolume: 10,
          targetValue: 5_000_000
        }
      }
    })

    render(
      <TeamManagerPerformanceCard
        context="team"
        items={[]}
        currency="XAF"
        countryCode="CM"
        selectedPeriod={activePeriod}
        onSelectPeriod={() => {}}
      />
    )

    expect(screen.getByText('Conclues')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.getByText('CA réalisé')).toBeInTheDocument()
    expect(screen.getByText('2,5 M XAF')).toBeInTheDocument()
  })

  it('displays consolidated closed count and revenue in Org / Coordinator view from orgPeriodReport', () => {
    mockUseOrgReport.mockReturnValue({
      isFetching: false,
      data: {
        globalCounts: { conclue: 7 },
        totalConcludedAmount: 1_200_000,
        conversionRate: 35,
        targets: {
          targetVolume: 20,
          targetValue: 4_000_000
        }
      }
    })

    render(
      <TeamManagerPerformanceCard
        context="org"
        items={[]}
        currency="XAF"
        countryCode="CM"
        selectedPeriod={activePeriod}
        onSelectPeriod={() => {}}
      />
    )

    expect(screen.getByText('Conclues')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.getByText('CA réalisé')).toBeInTheDocument()
    expect(screen.getByText('1,2 M XAF')).toBeInTheDocument()
  })

  it('falls back to inline concluded items when onSelectPeriod is omitted (Executive interim view)', () => {
    const nowIso = new Date().toISOString()

    render(
      <TeamManagerPerformanceCard
        context="org"
        currency="XAF"
        countryCode="CM"
        selectedPeriod={activePeriod}
        items={[
          {
            id: 'deal-1',
            status: 'conclue',
            amount: 450_000,
            concludedAt: nowIso
          },
          {
            id: 'deal-2',
            status: 'conclue',
            amount: 150_000,
            concludedAt: nowIso
          },
          {
            id: 'deal-3',
            status: 'prospection',
            amount: 800_000
          }
        ]}
      />
    )

    expect(screen.getByText('Conclues')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByText('CA réalisé')).toBeInTheDocument()
    expect(screen.getByText('600 K XAF')).toBeInTheDocument()
    expect(screen.getByText('800 K XAF')).toBeInTheDocument()
  })
})
