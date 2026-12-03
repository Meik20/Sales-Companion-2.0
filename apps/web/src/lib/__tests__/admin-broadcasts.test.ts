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
})
