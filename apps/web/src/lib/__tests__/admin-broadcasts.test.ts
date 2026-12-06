import { describe, it, expect } from 'vitest'
import {
  isBillingOwnerCandidate,
  matchesBroadcastAudience,
  resolveBroadcastContent,
  OFFICIAL_TEAM_SENDER_FR,
  OFFICIAL_TEAM_SENDER_EN,
  type AdminBroadcastRecord
} from '../admin-broadcasts'

describe('admin-broadcasts audience & localization', () => {
  const sm1Map = new Map<string, string | null>([['SC-CM-12345', 'sm1-uid']])

  it('strictly identifies only SM1 and independents as billing owners', () => {
    expect(
      isBillingOwnerCandidate({ uid: 'indep-1', role: 'independent', plan: 'pro' }, sm1Map)
    ).toBe(true)

    expect(
      isBillingOwnerCandidate(
        {
          uid: 'sm1-uid',
          role: 'manager',
          orgRole: 'senior_manager',
          orgCode: 'SC-CM-12345',
          plan: 'enterprise'
        },
        sm1Map
      )
    ).toBe(true)

    // SM2 inside same organization must be excluded
    expect(
      isBillingOwnerCandidate(
        {
          uid: 'sm2-uid',
          role: 'manager',
          orgRole: 'senior_manager',
          orgCode: 'SC-CM-12345',
          plan: 'enterprise'
        },
        sm1Map
      )
    ).toBe(false)

    // Team Manager, Executive, Commercial, Support Agent must all be excluded
    expect(
      isBillingOwnerCandidate(
        {
          uid: 'tm-1',
          role: 'manager',
          orgRole: 'team_manager',
          orgCode: 'SC-CM-12345',
          seniorManagerUid: 'sm1-uid',
          plan: 'enterprise'
        },
        sm1Map
      )
    ).toBe(false)
    expect(
      isBillingOwnerCandidate(
        {
          uid: 'exec-1',
          role: 'manager',
          orgRole: 'executive',
          orgCode: 'SC-CM-12345',
          plan: 'enterprise'
        },
        sm1Map
      )
    ).toBe(false)
    expect(
      isBillingOwnerCandidate(
        { uid: 'rep-1', role: 'member', orgCode: 'SC-CM-12345', plan: 'enterprise' },
        sm1Map
      )
    ).toBe(false)
    expect(
      isBillingOwnerCandidate(
        { uid: 'sup-1', role: 'support_agent', orgCode: 'SC-CM-12345', plan: 'enterprise' },
        sm1Map
      )
    ).toBe(false)
  })

  it('filters targeted campaigns by country, plan, and billingOwnersOnly', () => {
    const audience = {
      mode: 'targeted' as const,
      countries: ['CM'],
      plans: ['enterprise'] as Array<'enterprise'>,
      billingOwnersOnly: true
    }

    expect(
      matchesBroadcastAudience(
        {
          uid: 'sm1-uid',
          role: 'manager',
          orgRole: 'senior_manager',
          orgCode: 'SC-CM-12345',
          country: 'CM',
          plan: 'enterprise'
        },
        audience,
        sm1Map
      )
    ).toBe(true)

    // Wrong country
    expect(
      matchesBroadcastAudience(
        {
          uid: 'indep-sn',
          role: 'independent',
          country: 'SN',
          plan: 'enterprise'
        },
        audience,
        sm1Map
      )
    ).toBe(false)

    // Right country/plan, but SM2 (non-SM1)
    expect(
      matchesBroadcastAudience(
        {
          uid: 'sm2-uid',
          role: 'manager',
          orgRole: 'senior_manager',
          orgCode: 'SC-CM-12345',
          country: 'CM',
          plan: 'enterprise'
        },
        audience,
        sm1Map
      )
    ).toBe(false)
  })

  it('resolves official sender and falls back cleanly between FR and EN', () => {
    const record: AdminBroadcastRecord = {
      id: 'b1',
      category: 'promotion',
      priority: 'normal',
      titleFr: 'Offre spéciale',
      titleEn: '',
      messageFr: 'Profitez de -30%',
      messageEn: '',
      senderLabelFr: OFFICIAL_TEAM_SENDER_FR,
      senderLabelEn: OFFICIAL_TEAM_SENDER_EN,
      audience: { mode: 'all' },
      status: 'active',
      createdBy: 'admin-1',
      createdAt: '2026-12-04T00:00:00.000Z'
    }

    expect(resolveBroadcastContent(record, 'fr')).toEqual({
      title: 'Offre spéciale',
      message: 'Profitez de -30%',
      ctaLabel: null,
      senderLabel: "L'équipe Sales Companion 2.0"
    })
    expect(resolveBroadcastContent(record, 'en')).toEqual({
      title: 'Offre spéciale',
      message: 'Profitez de -30%',
      ctaLabel: null,
      senderLabel: 'The Sales Companion 2.0 Team'
    })
  })

  it('bounds expiringWithinDays strictly to active non-free subscriptions not yet expired', () => {
    const nowMs = Date.parse('2026-12-06T00:00:00.000Z')
    const audience = {
      mode: 'targeted' as const,
      countries: ['CM'],
      plans: ['enterprise'] as Array<'enterprise'>,
      billingOwnersOnly: true,
      expiringWithinDays: 3
    }

    // Active enterprise SM1 expiring in 2 days -> matched
    expect(
      matchesBroadcastAudience(
        {
          uid: 'sm1-uid',
          role: 'manager',
          orgRole: 'senior_manager',
          orgCode: 'SC-CM-12345',
          country: 'CM',
          plan: 'enterprise',
          subscriptionExpiresAt: '2026-12-08T00:00:00.000Z',
          active: true
        },
        audience,
        sm1Map,
        nowMs
      )
    ).toBe(true)

    // Already expired 10 days ago -> must NOT match
    expect(
      matchesBroadcastAudience(
        {
          uid: 'sm1-uid',
          role: 'manager',
          orgRole: 'senior_manager',
          orgCode: 'SC-CM-12345',
          country: 'CM',
          plan: 'enterprise',
          subscriptionExpiresAt: '2026-11-26T00:00:00.000Z',
          active: true
        },
        audience,
        sm1Map,
        nowMs
      )
    ).toBe(false)

    // Marked subscriptionExpired: true -> must NOT match
    expect(
      matchesBroadcastAudience(
        {
          uid: 'sm1-uid',
          role: 'manager',
          orgRole: 'senior_manager',
          orgCode: 'SC-CM-12345',
          country: 'CM',
          plan: 'enterprise',
          subscriptionExpiresAt: '2026-12-07T00:00:00.000Z',
          subscriptionExpired: true,
          active: true
        },
        audience,
        sm1Map,
        nowMs
      )
    ).toBe(false)

    // Expiring in 5 days (> 3) -> must NOT match
    expect(
      matchesBroadcastAudience(
        {
          uid: 'sm1-uid',
          role: 'manager',
          orgRole: 'senior_manager',
          orgCode: 'SC-CM-12345',
          country: 'CM',
          plan: 'enterprise',
          subscriptionExpiresAt: '2026-12-11T00:00:00.000Z',
          active: true
        },
        audience,
        sm1Map,
        nowMs
      )
    ).toBe(false)
  })

  it('rejects inactive accounts, missing country on country filter, empty targeted mode, and enforces frozen targetUserIds', () => {
    // Missing country must NOT fallback to CM
    expect(
      matchesBroadcastAudience(
        { uid: 'u-no-country', role: 'independent', plan: 'pro', country: null, active: true },
        { mode: 'targeted', countries: ['CM'] },
        sm1Map
      )
    ).toBe(false)

    // Inactive user excluded from both broadcast all and targeted
    expect(
      matchesBroadcastAudience(
        { uid: 'u-inactive', role: 'independent', country: 'CM', plan: 'pro', active: false },
        { mode: 'all' },
        sm1Map
      )
    ).toBe(false)

    // Empty targeted mode with no criteria must match nobody
    expect(
      matchesBroadcastAudience(
        { uid: 'u1', role: 'independent', country: 'CM', plan: 'pro', active: true },
        { mode: 'targeted' },
        sm1Map
      )
    ).toBe(false)

    // Frozen snapshot strictly limits delivery to targetUserIds
    const frozenAudience = {
      mode: 'targeted' as const,
      countries: ['CM'],
      freezeRecipients: true,
      targetUserIds: ['u-allowed']
    }
    expect(
      matchesBroadcastAudience(
        { uid: 'u-allowed', role: 'independent', country: 'CM', active: true },
        frozenAudience,
        sm1Map
      )
    ).toBe(true)
    expect(
      matchesBroadcastAudience(
        { uid: 'u-latecomer', role: 'independent', country: 'CM', active: true },
        frozenAudience,
        sm1Map
      )
    ).toBe(false)
    // Frozen empty snapshot (0 recipients) matches nobody
    expect(
      matchesBroadcastAudience(
        { uid: 'u-latecomer', role: 'independent', country: 'CM', active: true },
        { mode: 'targeted', countries: ['CM'], freezeRecipients: true, targetUserIds: [] },
        sm1Map
      )
    ).toBe(false)
  })
})
