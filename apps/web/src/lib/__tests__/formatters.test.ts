import { describe, it, expect } from 'vitest'
import { formatCurrencyAmount, formatShortDate } from '../formatters'

describe('formatters — Intl multi-pays', () => {
  it('formate les montants complets avec la devise de l organisation', () => {
    const frXaf = formatCurrencyAmount(29900, 'fr', 'XAF').replace(/\u202f|\u00a0/g, ' ')
    expect(frXaf).toBe('29 900 XAF')

    const frFcfa = formatCurrencyAmount(1500000, 'fr', 'FCFA').replace(/\u202f|\u00a0/g, ' ')
    expect(frFcfa).toBe('1 500 000 FCFA')

    const enUsd = formatCurrencyAmount(29900, 'en', 'USD')
    expect(enUsd).toBe('29,900 USD')
  })

  it('formate les dates courtes selon la langue active (FR/EN)', () => {
    const fr = formatShortDate('2026-11-13', 'fr')
    expect(fr.toLowerCase()).toContain('13')
    expect(fr.toLowerCase()).toContain('nov')

    const en = formatShortDate('2026-11-13', 'en')
    expect(en.toLowerCase()).toContain('13')
    expect(en.toLowerCase()).toContain('nov')

    // Timestamp Firestore { seconds }
    const ts = formatShortDate({ seconds: Math.floor(new Date('2026-11-13T10:00:00Z').getTime() / 1000) }, 'fr')
    expect(ts.toLowerCase()).toContain('13')
  })
})
