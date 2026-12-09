export type TargetAllocationMode = 'individual' | 'global'

export interface TargetMemberInput {
  uid: string
  name: string
}

export interface ComputedMemberTarget {
  memberId: string
  memberName: string
  targetVolume: number | null
  targetValue: number | null
}

/**
 * Calcule les objectifs individuels à enregistrer pour un lot de commerciaux
 * selon le mode choisi :
 * - 'individual' : chaque commercial sélectionné reçoit exactement les valeurs saisies.
 * - 'global'     : l'enveloppe globale saisie est répartie équitablement entre les
 *                  commerciaux sélectionnés, avec conservation stricte de la somme entière
 *                  (le reste éventuel +1 est distribué aux premiers commerciaux de la liste).
 */
export function computeTargetAllocations(params: {
  members: TargetMemberInput[]
  mode: TargetAllocationMode
  volumeInput: number | null
  valueInput: number | null
}): {
  allocations: ComputedMemberTarget[]
  totalVolume: number
  totalValue: number
} {
  const { members, mode, volumeInput, valueInput } = params
  if (members.length === 0) {
    return { allocations: [], totalVolume: 0, totalValue: 0 }
  }

  const hasVol = typeof volumeInput === 'number' && Number.isFinite(volumeInput) && volumeInput >= 0
  const hasVal = typeof valueInput === 'number' && Number.isFinite(valueInput) && valueInput >= 0

  if (mode === 'individual') {
    const vol = hasVol ? Math.round(volumeInput!) : null
    const val = hasVal ? Math.round(valueInput!) : null
    const allocations = members.map((m) => ({
      memberId: m.uid,
      memberName: m.name,
      targetVolume: vol,
      targetValue: val
    }))
    return {
      allocations,
      totalVolume: (vol ?? 0) * members.length,
      totalValue: (val ?? 0) * members.length
    }
  }

  const count = members.length
  const totalVol = hasVol ? Math.round(volumeInput!) : 0
  const totalVal = hasVal ? Math.round(valueInput!) : 0

  const baseVol = hasVol ? Math.floor(totalVol / count) : 0
  const remVol = hasVol ? totalVol % count : 0

  const baseVal = hasVal ? Math.floor(totalVal / count) : 0
  const remVal = hasVal ? totalVal % count : 0

  const allocations: ComputedMemberTarget[] = members.map((m, idx) => ({
    memberId: m.uid,
    memberName: m.name,
    targetVolume: hasVol ? baseVol + (idx < remVol ? 1 : 0) : null,
    targetValue: hasVal ? baseVal + (idx < remVal ? 1 : 0) : null
  }))

  return {
    allocations,
    totalVolume: totalVol,
    totalValue: totalVal
  }
}
