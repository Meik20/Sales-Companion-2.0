import { describe, it, expect } from 'vitest'
import {
  classifyAiPromptIntent,
  detectCityFromText,
  detectRegionFromText,
  detectSectorFromText
} from '../ai-intent'

describe('classifyAiPromptIntent', () => {
  it('classifies short greetings and acknowledgments without database lookup', () => {
    expect(classifyAiPromptIntent('Bonjour')).toBe('greeting')
    expect(classifyAiPromptIntent('Hello!')).toBe('greeting')
    expect(classifyAiPromptIntent('Salut, ça va ?')).toBe('greeting')
    expect(classifyAiPromptIntent('Merci beaucoup')).toBe('greeting')
  })

  it('classifies sales scripts, emails, and advice as coaching without database lookup', () => {
    expect(classifyAiPromptIntent('Rédige un script d’appel à froid')).toBe('coaching')
    expect(classifyAiPromptIntent('Draft a WhatsApp follow-up message')).toBe('coaching')
    expect(classifyAiPromptIntent('Comment répondre à une objection sur le prix ?')).toBe('coaching')
    expect(classifyAiPromptIntent('Écris un email de relance client')).toBe('coaching')
  })

  it('classifies company/prospect lookup and sector+city queries as database_search', () => {
    expect(classifyAiPromptIntent('3 entreprises BTP à Douala', 'CM')).toBe('database_search')
    expect(classifyAiPromptIntent('Find 3 BTP companies to prospect', 'CM')).toBe('database_search')
    expect(classifyAiPromptIntent('Trouve des pharmacies à Dakar', 'SN')).toBe('database_search')
    expect(classifyAiPromptIntent('Combien de prospects dans la base ?')).toBe('database_search')
    expect(classifyAiPromptIntent('Santé Douala', 'CM')).toBe('database_search')
  })

  it('detects sector, region and city helpers cleanly', () => {
    expect(detectSectorFromText('Entreprises BTP')).toBe('BTP & Construction')
    expect(detectCityFromText('Prospection à Douala', 'CM')).toBe('Douala')
    expect(detectRegionFromText('Prospects dans le Littoral', 'CM')).toBe('Littoral')
  })
})
