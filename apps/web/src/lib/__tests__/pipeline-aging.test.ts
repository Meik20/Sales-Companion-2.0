import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getDealSeverityScore,
  getPipelineAging,
  normalizePipelineStatus
} from '../pipelineAging'

describe('pipeline aging', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('normalizes the canonical pipeline statuses', () => {
    expect(normalizePipelineStatus('negotiation')).toBe('negociation')
    expect(normalizePipelineStatus('won')).toBe('conclue')
  })

  it('uses the latest activity to calculate active deal stagnation', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-30T12:00:00Z'))

    const aging = getPipelineAging(
      '2026-01-01T10:00:00Z',
      'prospection',
      '2026-01-02T10:00:00Z',
      '2026-11-28T10:00:00Z'
    )

    expect(aging.daysInPipeline).toBe(2)
    expect(aging.level).toBe('fresh')
  })

  it('returns an alert score for overdue follow-ups regardless of ISO suffixes', () => {
    expect(getDealSeverityScore(
      { status: 'prospection', nextFollowUp: '2026-11-29T10:00:00Z' },
      new Date('2026-11-30T12:00:00')
    )).toBe(3)
  })

  it('scores concluded deals lower than active deals', () => {
    expect(getDealSeverityScore(
      { status: 'conclue', nextFollowUp: '2020-01-01' },
      new Date('2026-11-30T12:00:00')
    )).toBe(0)
  })
})
