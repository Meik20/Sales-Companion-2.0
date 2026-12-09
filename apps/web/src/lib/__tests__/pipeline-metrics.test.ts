import { describe, it, expect } from 'vitest'
import {
  normalizePipelineStatus,
  isPipelineActive,
  getItemLineCount,
  calculatePipelineStats,
  calculateAttainmentRate,
  calculateRoRate,
  aggregateOrgSegmentTargets,
  evaluatePipelineAlerts,
  safeParseDate,
  parseDueDate
} from '../pipeline-metrics'

describe('pipeline-metrics canonical calculation rules', () => {
  describe('normalizePipelineStatus and isPipelineActive', () => {
    it('normalizes various status labels correctly', () => {
      expect(normalizePipelineStatus('Prospection')).toBe('prospection')
      expect(normalizePipelineStatus('lead')).toBe('prospection')
      expect(normalizePipelineStatus('in_progress')).toBe('negociation')
      expect(normalizePipelineStatus('negotiation')).toBe('negociation')
      expect(normalizePipelineStatus('conclue')).toBe('conclue')
      expect(normalizePipelineStatus('won')).toBe('conclue')
      expect(normalizePipelineStatus('signe')).toBe('conclue')
      expect(normalizePipelineStatus('perdu')).toBe('perdue')
      expect(normalizePipelineStatus('perdue')).toBe('perdue')
      expect(normalizePipelineStatus('lost')).toBe('perdue')
      expect(normalizePipelineStatus('abandon')).toBe('perdue')
      expect(normalizePipelineStatus('unknown_status')).toBe('other')
      expect(normalizePipelineStatus('')).toBe('other')
      expect(normalizePipelineStatus(null)).toBe('other')
      expect(normalizePipelineStatus(undefined)).toBe('other')
    })

    it('identifies active pipeline items (prospection & negotiation only)', () => {
      expect(isPipelineActive('prospection')).toBe(true)
      expect(isPipelineActive('negociation')).toBe(true)
      expect(isPipelineActive('conclue')).toBe(false)
      expect(isPipelineActive('perdue')).toBe(false)
      expect(isPipelineActive('perdu')).toBe(false)
      expect(isPipelineActive('other')).toBe(false)
      expect(isPipelineActive('corrompu')).toBe(false)
    })
  })

  describe('calculatePipelineStats', () => {
    const mockItems = [
      { id: '1', status: 'prospection', amount: 10000 },
      { id: '2', status: 'prospection', amount: 20000 },
      { id: '3', status: 'negociation', amount: 30000 },
      { id: '4', status: 'conclue', amount: 250000 },
      { id: '5', status: 'perdu', amount: 45000 },
      { id: '6', status: 'unknown_corrupted', amount: 15000 }
    ]

    it('calculates exact active count and active amount (excluding concluded deals and lost deals)', () => {
      const stats = calculatePipelineStats(mockItems)

      expect(stats.totalCount).toBe(6)
      // Portefeuille Actif = 2 prospection + 1 négociation = 3 (les affaires conclues et perdues sont strictement exclues)
      expect(stats.activeCount).toBe(3)
      // Valeur du Pipeline Actif = 10k + 20k + 30k = 60k (sans les 45k perdu + 15k inconnu)
      expect(stats.activePipelineAmount).toBe(60000)

      // Détails
      expect(stats.prospectionCount).toBe(2)
      expect(stats.prospectionAmount).toBe(30000)
      expect(stats.negociationCount).toBe(1)
      expect(stats.negociationAmount).toBe(30000)

      // Conclues
      expect(stats.conclueCount).toBe(1)
      expect(stats.concludedAmount).toBe(250000)

      // Perdues
      expect(stats.perdueCount).toBe(1)
      expect(stats.lostAmount).toBe(45000)
      expect(stats.lossRate).toBe(17) // 1/6 = 17%

      // Taux de conversion : 1 / 6 = 17%
      expect(stats.conversionRate).toBe(17)
    })

    it('handles empty items without errors', () => {
      const stats = calculatePipelineStats([])
      expect(stats.totalCount).toBe(0)
      expect(stats.activeCount).toBe(0)
      expect(stats.activePipelineAmount).toBe(0)
      expect(stats.conversionRate).toBe(0)
    })

    it('distinguishes opportunity counts from line counts across all stages', () => {
      const multiLineItems = [
        { id: '1', status: 'prospection', amount: 50000, lineCount: 5 },
        { id: '2', status: 'negociation', amount: 30000, lineCount: 3 },
        { id: '3', status: 'conclue', amount: 120000, lineCount: 10 },
        { id: '4', status: 'perdue', amount: 20000, lineCount: 2 }
      ]

      expect(getItemLineCount(undefined)).toBe(1)
      expect(getItemLineCount({ lineCount: 0 })).toBe(1)
      expect(getItemLineCount({ lineCount: '4' })).toBe(4)

      const stats = calculatePipelineStats(multiLineItems)
      // Opportunity counts (cards / deals)
      expect(stats.prospectionCount).toBe(1)
      expect(stats.negociationCount).toBe(1)
      expect(stats.activeCount).toBe(2)
      expect(stats.conclueCount).toBe(1)
      expect(stats.perdueCount).toBe(1)
      expect(stats.totalCount).toBe(4)
      expect(stats.conversionRate).toBe(25) // 1 / 4 = 25%
      expect(stats.lossRate).toBe(25) // 1 / 4 = 25%
      // Line counts (volume)
      expect(stats.prospectionLines).toBe(5)
      expect(stats.negociationLines).toBe(3)
      expect(stats.activeLinesCount).toBe(8)
      expect(stats.concludedLines).toBe(10)
      expect(stats.lostLines).toBe(2)
      expect(stats.totalLines).toBe(20)
      expect(stats.activePipelineAmount).toBe(80000)
      expect(stats.concludedAmount).toBe(120000)
    })

    it('aggregates active opportunities across three field sales reps', () => {
      const reps = ['rep-north', 'rep-center', 'rep-south']
      const teamItems = reps.flatMap((assignedTo, index) => [
        { id: `${assignedTo}-prospecting`, assignedTo, status: 'prospection', amount: (index + 1) * 10000 },
        { id: `${assignedTo}-negotiation`, assignedTo, status: 'negociation', amount: (index + 1) * 5000 },
        { id: `${assignedTo}-closed`, assignedTo, status: 'conclue', amount: 20000 }
      ])

      expect(new Set(teamItems.map((item) => item.assignedTo)).size).toBe(3)

      const stats = calculatePipelineStats(teamItems)
      expect(stats.activeCount).toBe(6)
      expect(stats.activePipelineAmount).toBe(90000)
      expect(stats.conclueCount).toBe(3)
      expect(stats.concludedAmount).toBe(60000)
    })
  })

  describe('calculateAttainmentRate and calculateRoRate', () => {
    it('calculates attainment rate correctly', () => {
      expect(calculateAttainmentRate(6, 150)).toBe(4) // 4%
      expect(calculateAttainmentRate(250000, 900000)).toBe(28) // 28%
      expect(calculateAttainmentRate(50, null)).toBeNull()
      expect(calculateAttainmentRate(50, 0)).toBeNull()
    })

    it('calculates composite RO rate as the average of volume and value attainment', () => {
      // (4% + 28%) / 2 = 16%
      expect(calculateRoRate(4, 28)).toBe(16)
      // Only volume defined
      expect(calculateRoRate(40, null)).toBe(40)
      // Only value defined
      expect(calculateRoRate(null, 70)).toBe(70)
      // Neither defined: fallback to conversion rate
      expect(calculateRoRate(null, null, 19)).toBe(19)
    })
  })

  describe('aggregateOrgSegmentTargets', () => {
    const managers = [
      { uid: 'sm-1', isSenior: true, orgRole: 'senior_manager' },
      { uid: 'tm-1', isSenior: false, orgRole: 'team_manager' },
      { uid: 'tm-2', isSenior: false, orgRole: 'team_manager' }
    ]

    const targets = [
      // Senior Manager residual target (MUST BE EXCLUDED)
      { managerUid: 'sm-1', targetVolume: 100, targetValue: 500000, period: '2026-10' },
      // Team Manager 1 target
      { managerUid: 'tm-1', targetVolume: 100, targetValue: 600000, period: '2026-10' },
      // Team Manager 2 target
      { managerUid: 'tm-2', targetVolume: 50, targetValue: 300000, period: '2026-10' }
    ]

    it('strictly excludes Senior Manager targets and sums only operational Team Managers', () => {
      const result = aggregateOrgSegmentTargets(managers, targets)

      // Volume = 100 (tm-1) + 50 (tm-2) = 150 (NOT 250)
      expect(result.targetVolume).toBe(150)
      // Valeur = 600k (tm-1) + 300k (tm-2) = 900k (NOT 1.4M)
      expect(result.targetValue).toBe(900000)
      expect(result.period).toBe('2026-10')
      expect(result.teamManagersCount).toBe(2)
    })

    it('returns null for empty or zero targets', () => {
      const result = aggregateOrgSegmentTargets(managers, [])
      expect(result.targetVolume).toBeNull()
      expect(result.targetValue).toBeNull()
    })

    it('filters strictly by activePeriod when provided (bottom-up pyramidal rule)', () => {
      const mixedTargets = [
        { managerUid: 'tm-1', targetVolume: 50, targetValue: 300000, period: '2026-11' },
        { managerUid: 'tm-1', targetVolume: 100, targetValue: 600000, period: '2026-10' }, // Mois passé
        { managerUid: 'tm-2', targetVolume: 20, targetValue: 100000, period: '2026-10' }  // Mois passé
      ]
      const result = aggregateOrgSegmentTargets(managers, mixedTargets, '2026-11')
      expect(result.targetVolume).toBe(50)
      expect(result.targetValue).toBe(300000)
      expect(result.period).toBe('2026-11')
    })
  })

  describe('safeParseDate and parseDueDate', () => {
    it('safely parses strings, numbers, Dates, and Firestore timestamp objects', () => {
      expect(safeParseDate('2026-11-13T10:00:00Z')).toBeInstanceOf(Date)
      expect(safeParseDate(1700000000000)).toBeInstanceOf(Date)
      expect(safeParseDate(new Date())).toBeInstanceOf(Date)
      expect(safeParseDate({ _seconds: 1700000000 })).toBeInstanceOf(Date)
      expect(safeParseDate({ seconds: 1700000000 })).toBeInstanceOf(Date)
      expect(safeParseDate({ toDate: () => new Date('2026-11-13') })).toBeInstanceOf(Date)
      expect(safeParseDate(null)).toBeNull()
      expect(safeParseDate(undefined)).toBeNull()
      expect(safeParseDate('not-a-date')).toBeNull()
    })

    it('extracts YYYY-MM-DD from various follow up fields in an item', () => {
      expect(parseDueDate({ nextFollowUp: '2026-11-13T10:00:00Z' })).toBe('2026-11-13')
      expect(parseDueDate({ nextActionDate: '2026-11-15' })).toBe('2026-11-15')
      expect(parseDueDate({ reminderDate: { _seconds: 1763164800 } })).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(parseDueDate({})).toBeNull()
    })

    it('normalizes timestamp due dates in the organization timezone', () => {
      const item = { nextFollowUp: '2026-11-30T23:30:00Z' }
      expect(parseDueDate(item, 'CM')).toBe('2026-12-01')
      expect(parseDueDate(item, 'SN')).toBe('2026-11-30')
    })
  })

  describe('evaluatePipelineAlerts', () => {
    it('deduplicates opportunities that are both overdue and stagnant (zero double-counting)', () => {
      const now = new Date('2026-12-02T10:00:00Z')
      const items = [
        // 1. Both overdue (43d) AND stagnant (35d in negotiation) -> counts once in alertCount
        {
          id: 'overlap-1',
          status: 'negociation',
          nextFollowUp: '2026-10-20',
          updatedAt: '2026-10-28T10:00:00Z',
          createdAt: '2026-10-15T10:00:00Z'
        },
        // 2. Overdue only (recent update, fresh aging)
        {
          id: 'overdue-only',
          status: 'prospection',
          nextFollowUp: '2026-12-01',
          updatedAt: '2026-12-01T10:00:00Z',
          createdAt: '2026-11-30T10:00:00Z'
        },
        // 3. Stagnant only (no nextFollowUp, 12d in prospection > 7d warning threshold)
        {
          id: 'stagnant-only',
          status: 'prospection',
          updatedAt: '2026-11-20T10:00:00Z',
          createdAt: '2026-11-20T10:00:00Z'
        },
        // 4. Due today only (fresh) -> todayCount = 1, does NOT inflate alertCount
        {
          id: 'today-fresh',
          status: 'prospection',
          nextFollowUp: '2026-12-02',
          updatedAt: '2026-12-02T08:00:00Z',
          createdAt: '2026-12-02T08:00:00Z'
        },
        // 5. Closed / Lost deals with old dates -> strictly ignored
        {
          id: 'closed-deal',
          status: 'conclue',
          nextFollowUp: '2026-10-01',
          updatedAt: '2026-10-01T10:00:00Z',
          createdAt: '2026-09-01T10:00:00Z'
        },
        {
          id: 'lost-deal',
          status: 'perdue',
          nextFollowUp: '2026-10-01',
          updatedAt: '2026-10-01T10:00:00Z',
          createdAt: '2026-09-01T10:00:00Z'
        }
      ]

      const res = evaluatePipelineAlerts(items, {
        countryCode: 'CM',
        lang: 'fr',
        now
      })

      expect(res.overdueCount).toBe(2) // overlap-1 + overdue-only
      expect(res.stagnantCount).toBe(2) // overlap-1 + stagnant-only
      expect(res.alertCount).toBe(3) // 3 unique deals, NOT 2 + 2 = 4
      expect(res.alerts.map((a) => a.item.id)).toEqual([
        'overlap-1',
        'overdue-only',
        'stagnant-only'
      ])
      expect(res.todayCount).toBe(1)
      expect(res.todayLeads.map((t) => t.item.id)).toEqual(['today-fresh'])
      expect(res.alerts.find((a) => a.item.id === 'stagnant-only')?.effectiveDueDate).toBe('2026-11-20')
    })

    it('falls back to updatedAt date when a stagnant deal lacks both follow-up and entry dates', () => {
      const now = new Date('2026-12-02T10:00:00Z')
      const res = evaluatePipelineAlerts(
        [
          {
            id: 'stagnant-no-entry-dates',
            status: 'negociation',
            updatedAt: '2026-10-01T10:00:00Z'
          }
        ],
        { countryCode: 'CM', lang: 'en', now }
      )

      expect(res.stagnantCount).toBe(1)
      expect(res.alertCount).toBe(1)
      expect(res.alerts[0]?.effectiveDueDate).toBe('2026-10-01')
    })
  })
})
