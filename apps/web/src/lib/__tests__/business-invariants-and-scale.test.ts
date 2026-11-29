import { describe, it, expect } from 'vitest'
import {
  calculatePipelineStats,
  aggregateOrgSegmentTargets,
  normalizePipelineStatus
} from '../pipeline-metrics'
import { getOrgMonthPeriod, getOrgTimezone } from '../monthly-cycle'
import { COUNTRY_CURRENCIES } from '@sales-companion/shared'

describe('Business Invariants & Scale Benchmarks (1,000 & 10,000 deals)', () => {
  it('excludes concluded deals from activeCount and consolidates only operational Team Managers', () => {
    const items = [
      { status: 'prospection', amount: 100_000 },
      { status: 'negociation', amount: 250_000 },
      { status: 'conclue', amount: 500_000 },
      { status: 'perdue', amount: 75_000 }
    ]

    const stats = calculatePipelineStats(items)
    expect(stats.activeCount).toBe(2) // prospection + negociation ONLY
    expect(stats.activePipelineAmount).toBe(350_000)
    expect(stats.conclueCount).toBe(1)
    expect(stats.concludedAmount).toBe(500_000)

    const managers = [
      { uid: 'sm-1', isSenior: true, orgRole: 'senior_manager' },
      { uid: 'tm-1', isSenior: false, orgRole: 'team_manager' },
      { uid: 'tm-2', isSenior: false, orgRole: 'team_manager' }
    ]
    const targets = [
      { managerUid: 'sm-1', period: '2026-11', targetVolume: 999, targetValue: 999_999 },
      { managerUid: 'tm-1', period: '2026-11', targetVolume: 10, targetValue: 1_000_000 },
      { managerUid: 'tm-2', period: '2026-11', targetVolume: 15, targetValue: 2_000_000 }
    ]
    const consolidated = aggregateOrgSegmentTargets(managers, targets, '2026-11')

    // Senior Managers are NEVER included in operational targets
    expect(consolidated.targetVolume).toBe(25)
    expect(consolidated.targetValue).toBe(3_000_000)
  })

  it('resolves org month period in local org timezone rather than raw UTC at month boundaries', () => {
    // 2026-11-30T23:30:00Z is already 2026-12-01 00:30 in Africa/Douala (UTC+1)
    const boundaryDate = new Date('2026-11-30T23:30:00.000Z')
    expect(getOrgTimezone('CM')).toBe('Africa/Douala')
    expect(getOrgMonthPeriod('CM', boundaryDate)).toBe('2026-12')
    // In Dakar (Africa/Dakar, UTC+0), it is still 2026-11
    expect(getOrgTimezone('SN')).toBe('Africa/Dakar')
    expect(getOrgMonthPeriod('SN', boundaryDate)).toBe('2026-11')

    expect(COUNTRY_CURRENCIES.CM).toBe('XAF')
    expect(COUNTRY_CURRENCIES.SN).toBe('XOF')
  })

  it('computes pipeline stats over 1,000 and 10,000 deals accurately under 250ms', () => {
    const buildDeals = (count: number) =>
      Array.from({ length: count }, (_, idx) => ({
        status:
          idx % 4 === 0
            ? 'prospection'
            : idx % 4 === 1
              ? 'negociation'
              : idx % 4 === 2
                ? 'conclue'
                : 'perdue',
        amount: 10_000
      }))

    const deals1k = buildDeals(1_000)
    const t0 = performance.now()
    const stats1k = calculatePipelineStats(deals1k)
    const dt1k = performance.now() - t0
    expect(stats1k.activeCount).toBe(500)
    expect(stats1k.conclueCount).toBe(250)
    expect(dt1k).toBeLessThan(100)

    const deals10k = buildDeals(10_000)
    const t1 = performance.now()
    const stats10k = calculatePipelineStats(deals10k)
    const dt10k = performance.now() - t1
    expect(stats10k.activeCount).toBe(5_000)
    expect(stats10k.conclueCount).toBe(2_500)
    expect(stats10k.concludedAmount).toBe(25_000_000)
    expect(normalizePipelineStatus('won')).toBe('conclue')
    expect(dt10k).toBeLessThan(250)
  })
})
