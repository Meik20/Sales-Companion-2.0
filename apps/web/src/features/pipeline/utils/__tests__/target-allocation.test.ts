import { describe, it, expect } from 'vitest'
import { computeTargetAllocations } from '../target-allocation'

describe('computeTargetAllocations', () => {
  const members = [
    { uid: 'rep-1', name: 'Denise ABANDA' },
    { uid: 'rep-2', name: 'James EBONG' },
    { uid: 'rep-3', name: 'Paul MBARGA' }
  ]

  it('assigns exact individual targets to every selected member in individual mode', () => {
    const res = computeTargetAllocations({
      members: members.slice(0, 2),
      mode: 'individual',
      volumeInput: 61,
      valueInput: 286_000
    })

    expect(res.allocations).toEqual([
      { memberId: 'rep-1', memberName: 'Denise ABANDA', targetVolume: 61, targetValue: 286_000 },
      { memberId: 'rep-2', memberName: 'James EBONG', targetVolume: 61, targetValue: 286_000 }
    ])
    expect(res.totalVolume).toBe(122)
    expect(res.totalValue).toBe(572_000)
  })

  it('splits global targets evenly when divisible in global mode', () => {
    const res = computeTargetAllocations({
      members: members.slice(0, 2),
      mode: 'global',
      volumeInput: 122,
      valueInput: 572_000
    })

    expect(res.allocations).toEqual([
      { memberId: 'rep-1', memberName: 'Denise ABANDA', targetVolume: 61, targetValue: 286_000 },
      { memberId: 'rep-2', memberName: 'James EBONG', targetVolume: 61, targetValue: 286_000 }
    ])
    expect(res.totalVolume).toBe(122)
    expect(res.totalValue).toBe(572_000)
  })

  it('preserves exact integer sum when global volume/value has a remainder', () => {
    const res = computeTargetAllocations({
      members,
      mode: 'global',
      volumeInput: 10,
      valueInput: 100
    })

    expect(res.allocations.map((a) => a.targetVolume)).toEqual([4, 3, 3])
    expect(res.allocations.map((a) => a.targetValue)).toEqual([34, 33, 33])
    expect(res.totalVolume).toBe(10)
    expect(res.totalValue).toBe(100)
  })

  it('returns empty list when no members are selected', () => {
    const res = computeTargetAllocations({
      members: [],
      mode: 'global',
      volumeInput: 50,
      valueInput: 100_000
    })
    expect(res.allocations).toEqual([])
    expect(res.totalVolume).toBe(0)
    expect(res.totalValue).toBe(0)
  })
})
