import { describe, it, expect } from 'vitest'
import {
  buildRenewalSlotKey,
  getCalendarDaysRemainingInTimezone,
  isUserEligibleForRenewalReminder,
  shouldSendRenewalEmail,
  shouldSendRenewalSlot
} from '../renewal-reminders'

describe('renewal-reminders policy (J-7 morning, J-3..J-0 twice daily, SM1 only)', () => {
  it('follows exact J-7 morning only, J-6..J-4 silent, and J-3..J-0 twice daily cadence', () => {
    expect(shouldSendRenewalSlot(8, 'morning')).toBe(false)
    expect(shouldSendRenewalSlot(7, 'morning')).toBe(true)
    expect(shouldSendRenewalSlot(7, 'evening')).toBe(false)
    expect(shouldSendRenewalSlot(6, 'morning')).toBe(false)
    expect(shouldSendRenewalSlot(5, 'evening')).toBe(false)
    expect(shouldSendRenewalSlot(4, 'morning')).toBe(false)

    for (const day of [3, 2, 1, 0]) {
      expect(shouldSendRenewalSlot(day, 'morning')).toBe(true)
      expect(shouldSendRenewalSlot(day, 'evening')).toBe(true)
    }

    expect(shouldSendRenewalSlot(-1, 'morning')).toBe(false)
  })

  it('sends email only on key milestones to save email quota while keeping twice-daily in-app', () => {
    expect(shouldSendRenewalEmail(7, 'morning')).toBe(true)
    expect(shouldSendRenewalEmail(7, 'evening')).toBe(false)
    expect(shouldSendRenewalEmail(3, 'morning')).toBe(true)
    expect(shouldSendRenewalEmail(3, 'evening')).toBe(false)
    expect(shouldSendRenewalEmail(2, 'morning')).toBe(false)
    expect(shouldSendRenewalEmail(1, 'morning')).toBe(true)
    expect(shouldSendRenewalEmail(0, 'morning')).toBe(false)
    expect(shouldSendRenewalEmail(0, 'evening')).toBe(true)
  })

  it('computes exact calendar days remaining in Africa/Douala timezone', () => {
    // 2026-12-10T22:59:59Z is 2026-12-10T23:59:59 in Africa/Douala (UTC+1)
    const expiresAt = new Date('2026-12-10T22:59:59.999Z')
    const nowJ7 = new Date('2026-12-03T08:00:00.000Z') // Dec 3 09:00 Douala
    const nowJ3 = new Date('2026-12-07T16:00:00.000Z') // Dec 7 17:00 Douala
    const nowJ0 = new Date('2026-12-10T16:00:00.000Z') // Dec 10 17:00 Douala

    expect(getCalendarDaysRemainingInTimezone(expiresAt, 'Africa/Douala', nowJ7)).toBe(7)
    expect(getCalendarDaysRemainingInTimezone(expiresAt, 'Africa/Douala', nowJ3)).toBe(3)
    expect(getCalendarDaysRemainingInTimezone(expiresAt, 'Africa/Douala', nowJ0)).toBe(0)
  })

  it('allows only SM1 in organizations and active paid independents', () => {
    const sm1Map = new Map<string, string | null>([['SC-CM-ORG1', 'sm1-uid']])

    expect(
      isUserEligibleForRenewalReminder(
        'sm1-uid',
        {
          plan: 'enterprise',
          role: 'manager',
          orgRole: 'senior_manager',
          orgCode: 'SC-CM-ORG1',
          subscriptionExpired: false
        },
        sm1Map
      )
    ).toBe(true)

    // SM2, TM, Member, Support Agent in same org must be rejected
    for (const [uid, extra] of [
      ['sm2-uid', { role: 'manager', orgRole: 'senior_manager' }],
      ['tm-uid', { role: 'manager', orgRole: 'team_manager', seniorManagerUid: 'sm1-uid' }],
      ['exec-uid', { role: 'manager', orgRole: 'executive' }],
      ['rep-uid', { role: 'member' }],
      ['sup-uid', { role: 'support_agent' }]
    ] as const) {
      expect(
        isUserEligibleForRenewalReminder(
          uid,
          { plan: 'enterprise', orgCode: 'SC-CM-ORG1', ...extra },
          sm1Map
        )
      ).toBe(false)
    }

    // Paid independent is eligible, free independent is not
    expect(
      isUserEligibleForRenewalReminder('ind-1', { plan: 'pro', role: 'independent' }, sm1Map)
    ).toBe(true)
    expect(
      isUserEligibleForRenewalReminder('ind-free', { plan: 'free', role: 'independent' }, sm1Map)
    ).toBe(false)
  })

  it('builds unique idempotency keys per expiry, local day, and slot', () => {
    expect(buildRenewalSlotKey('2026-12-10', '2026-12-07', 'morning')).toBe(
      '2026-12-10_2026-12-07_morning'
    )
    expect(buildRenewalSlotKey('2026-12-10', '2026-12-07', 'evening')).toBe(
      '2026-12-10_2026-12-07_evening'
    )
  })
})
