import { describe, expect, it } from 'vitest'
import { getPipelineCardBadgeData } from '../PipelineCardBadges'

describe('Pipeline card badges', () => {
  const now = new Date('2026-11-30T12:00:00Z')

  it('limits each opportunity to at most two badges', () => {
    const badges = getPipelineCardBadgeData(
      {
        status: 'prospection',
        nextFollowUp: '2026-11-29',
        createdAt: '2026-11-01T10:00:00Z',
        amount: 125000,
        currency: 'XAF'
      },
      { lang: 'fr', countryCode: 'CM', now }
    )

    expect(badges).toHaveLength(2)
    expect(badges[0]?.tone).toBe('danger')
    expect(badges[1]?.key).toBe('amount')
  })

  it('uses the organization currency and language for non-overdue cards', () => {
    const badges = getPipelineCardBadgeData(
      {
        status: 'prospection',
        nextFollowUp: '2026-12-01',
        createdAt: '2026-11-28T10:00:00Z',
        amount: 125000
      },
      { lang: 'en', countryCode: 'SN', currency: 'XOF', now }
    )

    expect(badges[1]?.label).toContain('XOF')
    expect(badges[0]?.tone).toBe('active')
  })
})
