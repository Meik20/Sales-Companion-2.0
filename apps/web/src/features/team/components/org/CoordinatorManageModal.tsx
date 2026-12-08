'use client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/Button'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useToast } from '@/hooks/useToast'
import { useTranslation } from '@/providers/I18nProvider'
import { Crown, X } from 'lucide-react'
import type { InterimSegmentItem, OrgCoordinatorItem, OrgData } from './types'

interface CoordinatorManageModalProps {
  coordinator: OrgCoordinatorItem | null
  orgData: OrgData | null
  onClose: () => void
  onOrgChange: (updater: (prev: OrgData | null) => OrgData | null) => void
  onRefreshOrg: () => Promise<void>
}

export function CoordinatorManageModal({
  coordinator,
  orgData,
  onClose,
  onOrgChange,
  onRefreshOrg
}: CoordinatorManageModalProps) {
  const { user } = useCurrentUser()
  const { pushToast } = useToast()
  const { lang } = useTranslation()
  const isEn = lang === 'en'

  const [coordNewSegment, setCoordNewSegment] = useState('')
  const [coordNewZone, setCoordNewZone] = useState('')
  const [coordPropagate, setCoordPropagate] = useState(false)
  const [savingCoordinator, setSavingCoordinator] = useState(false)

  const [selectedInterimZoneKey, setSelectedInterimZoneKey] = useState('')
  const [savingInterim, setSavingInterim] = useState(false)

  const [unassignZoneOpen, setUnassignZoneOpen] = useState(false)
  const [unassignZoneMode, setUnassignZoneMode] = useState<'vacant' | 'interim'>('vacant')
  const [unassignInterimUid, setUnassignInterimUid] = useState('')
  const [unassigningZone, setUnassigningZone] = useState(false)

  const [interimRemoveTarget, setInterimRemoveTarget] = useState<{
    segment: string
    zone: string | null
    displaySegment: string
  } | null>(null)
  const [interimRemoveMode, setInterimRemoveMode] = useState<'reassign' | 'close'>('reassign')
  const [interimReassignUid, setInterimReassignUid] = useState('')

  const coordinatorUid = coordinator?.uid
  const coordinatorSegment = coordinator?.segment
  const coordinatorZone = coordinator?.zone

  useEffect(() => {
    if (!coordinatorUid) return
    setCoordNewSegment(coordinatorSegment?.split('(')[0]?.trim() || '')
    setCoordNewZone(coordinatorZone || '')
    setCoordPropagate(false)
    setSelectedInterimZoneKey('')
    setUnassignZoneOpen(false)
    setInterimRemoveTarget(null)
  }, [coordinatorUid, coordinatorSegment, coordinatorZone])

  if (!coordinator) return null

  const activeCoordinator =
    (orgData?.coordinators || []).find((c) => c.uid === coordinator.uid) || coordinator
  const otherCoords = (orgData?.coordinators || []).filter((c) => c.uid !== activeCoordinator.uid)

  const handleUpdateCoordinatorSegment = async () => {
    if (!coordNewSegment.trim()) return
    setSavingCoordinator(true)
    try {
      const token = await user?.getIdToken()
      const res = await fetch('/api/team/org/coordinator/update', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          coordinatorUid: activeCoordinator.uid,
          newSegment: coordNewSegment.trim(),
          newZone: coordNewZone.trim(),
          propagateToSubordinates: coordPropagate
        })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || 'Erreur lors de la mise à jour')

      onOrgChange((prev) => {
        if (!prev) return prev
        const updatedCoordinators = (prev.coordinators || []).map((c) => {
          if (c.uid === activeCoordinator.uid) {
            return {
              ...c,
              segment: data.coordinator?.segment || coordNewSegment.trim().toUpperCase(),
              zone: data.coordinator?.zone || coordNewZone.trim(),
              displaySegment: data.coordinator?.displaySegment
            }
          }
          return c
        })
        const nextState: OrgData = { ...prev, coordinators: updatedCoordinators }
        if (activeCoordinator.uid === user?.uid) {
          nextState.segment = data.coordinator?.segment || coordNewSegment.trim().toUpperCase()
          nextState.zone = data.coordinator?.zone || coordNewZone.trim()
          nextState.displaySegment = data.coordinator?.displaySegment
        }
        return nextState
      })

      pushToast({
        type: 'success',
        title: isEn ? 'Coordinator profile updated' : 'Profil Coordinateur mis à jour',
        description: data.message
      })
      onClose()
    } catch (err: any) {
      pushToast({
        type: 'error',
        title: isEn ? 'Update failed' : 'Échec de la mise à jour',
        description: err.message
      })
    } finally {
      setSavingCoordinator(false)
    }
  }

  const openUnassignZonePanel = () => {
    setUnassignZoneMode('vacant')
    setUnassignInterimUid(otherCoords[0]?.uid || '')
    setUnassignZoneOpen(true)
  }

  const handleConfirmUnassignZone = async () => {
    if (unassignZoneMode === 'interim' && !unassignInterimUid) return
    setUnassigningZone(true)
    try {
      const token = await user?.getIdToken()
      const res = await fetch('/api/team/org/coordinator/unassign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          coordinatorUid: activeCoordinator.uid,
          interimCoordinatorUid: unassignZoneMode === 'interim' ? unassignInterimUid : undefined
        })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || 'Erreur lors du retrait de la zone')

      setCoordNewSegment('')
      setCoordNewZone('')
      setUnassignZoneOpen(false)
      await onRefreshOrg()

      pushToast({
        type: 'success',
        title: isEn ? 'Coordinator removed from zone' : 'Coordinateur retiré de la zone',
        description: data.message
      })
    } catch (err: any) {
      pushToast({
        type: 'error',
        title: isEn ? 'Removal failed' : 'Échec du retrait',
        description: err.message
      })
    } finally {
      setUnassigningZone(false)
    }
  }

  const handleAssignInterim = async () => {
    if (!selectedInterimZoneKey) return
    const chosenZone = (orgData?.unassignedZones || []).find(
      (z) => z.displaySegment === selectedInterimZoneKey
    )
    if (!chosenZone) return
    setSavingInterim(true)
    try {
      const token = await user?.getIdToken()
      const res = await fetch('/api/team/org/coordinator/interim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          coordinatorUid: activeCoordinator.uid,
          action: 'assign',
          segment: chosenZone.segment,
          zone: chosenZone.zone || ''
        })
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.message || data.error || "Erreur lors de l'assignation de l'intérim")
      }

      setSelectedInterimZoneKey('')
      await onRefreshOrg()

      pushToast({
        type: 'success',
        title: isEn ? 'Interim assigned' : 'Intérim affecté',
        description: data.message
      })
    } catch (err: any) {
      pushToast({
        type: 'error',
        title: isEn ? 'Interim assignment failed' : "Échec de l'affectation",
        description: err.message
      })
    } finally {
      setSavingInterim(false)
    }
  }

  const openRemoveInterimModal = (it: InterimSegmentItem) => {
    const displaySeg = it.displaySegment || (it.zone ? `${it.segment} (${it.zone})` : it.segment)
    setInterimRemoveTarget({
      segment: it.segment,
      zone: it.zone || null,
      displaySegment: displaySeg
    })
    setInterimRemoveMode(otherCoords.length > 0 ? 'reassign' : 'close')
    setInterimReassignUid(otherCoords[0]?.uid || '')
  }

  const handleConfirmRemoveInterim = async () => {
    if (!interimRemoveTarget) return
    if (interimRemoveMode === 'reassign' && !interimReassignUid) return
    setSavingInterim(true)
    try {
      const token = await user?.getIdToken()
      const res = await fetch('/api/team/org/coordinator/interim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          coordinatorUid: activeCoordinator.uid,
          action: 'remove',
          segment: interimRemoveTarget.segment,
          zone: interimRemoveTarget.zone,
          targetCoordinatorUid: interimRemoveMode === 'reassign' ? interimReassignUid : undefined
        })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || "Erreur lors du retrait de l'intérim")

      onOrgChange((prev) => {
        if (!prev) return prev
        const updatedCoordinators = (prev.coordinators || []).map((c) => {
          if (c.uid === activeCoordinator.uid) {
            return { ...c, interimSegments: data.interimSegments }
          }
          if (
            data.targetCoordinatorUid &&
            c.uid === data.targetCoordinatorUid &&
            data.targetInterimSegments
          ) {
            return { ...c, interimSegments: data.targetInterimSegments }
          }
          return c
        })
        return { ...prev, coordinators: updatedCoordinators }
      })
      setInterimRemoveTarget(null)
      await onRefreshOrg()

      pushToast({
        type: 'success',
        title:
          interimRemoveMode === 'reassign'
            ? isEn
              ? 'Interim reassigned'
              : 'Intérim réattribué'
            : isEn
              ? 'Interim removed'
              : 'Intérim retiré',
        description: data.message
      })
    } catch (err: any) {
      pushToast({
        type: 'error',
        title: isEn ? 'Removal failed' : 'Échec du retrait',
        description: err.message
      })
    } finally {
      setSavingInterim(false)
    }
  }

  const currentInterims = new Set(
    (activeCoordinator.interimSegments || []).map((it) =>
      String(it?.displaySegment || (it?.zone ? `${it.segment} (${it.zone})` : it?.segment) || '')
        .trim()
        .toLowerCase()
    )
  )
  const selectableZones = (orgData?.unassignedZones || []).filter(
    (z) =>
      !z.interimByUid &&
      !z.interimByName &&
      !currentInterims.has(z.displaySegment.trim().toLowerCase())
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-elevation-3 flex flex-col gap-3.5"
        style={{ backgroundColor: 'var(--card)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Crown size={16} className="text-primary" />
            <span className="text-[14.5px] font-bold text-foreground">
              {isEn ? 'Coordinator Profile' : 'Profil Coordinateur'} :{' '}
              <span className="text-primary">{activeCoordinator.name}</span>
            </span>
          </div>
          <button
            type="button"
            data-compact-btn="true"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
            aria-label={isEn ? 'Close' : 'Fermer'}
          >
            <X size={16} />
          </button>
        </div>

        {/* Email & Current Zone */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
          <div className="rounded-lg border border-border bg-secondary/20 p-2.5">
            <span className="text-muted-foreground block text-[10.5px] font-semibold">
              {isEn ? 'Email' : 'E-mail'}
            </span>
            <span className="font-bold text-foreground truncate block">
              {activeCoordinator.email}
            </span>
          </div>
          <div className="rounded-lg border border-border bg-secondary/20 p-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-muted-foreground block text-[10.5px] font-semibold">
                {isEn ? 'Current Zone' : 'Zone actuelle'}
              </span>
              <span className="font-bold text-foreground truncate block">
                {activeCoordinator.displaySegment ||
                  activeCoordinator.segment ||
                  (isEn ? 'Unassigned' : 'Aucune zone affectée')}
              </span>
            </div>
            {(activeCoordinator.displaySegment || activeCoordinator.segment) && (
              <button
                type="button"
                data-compact-btn="true"
                onClick={openUnassignZonePanel}
                className="shrink-0 text-[10.5px] font-semibold text-destructive hover:text-destructive/80 px-2 py-1 rounded-md border border-destructive/30 hover:bg-destructive/10 transition-colors cursor-pointer"
              >
                {isEn ? 'Remove from zone' : 'Retirer de la zone'}
              </button>
            )}
          </div>
        </div>

        {/* Retrait de zone */}
        {unassignZoneOpen && (activeCoordinator.displaySegment || activeCoordinator.segment) && (
          <div className="rounded-lg border border-destructive/40 bg-card p-3 space-y-2.5">
            <div className="text-[12px] font-bold text-foreground">
              {isEn
                ? `Remove ${activeCoordinator.name} from zone "${activeCoordinator.displaySegment || activeCoordinator.segment}"`
                : `Retirer ${activeCoordinator.name} de la zone « ${activeCoordinator.displaySegment || activeCoordinator.segment} »`}
            </div>
            <p className="text-[11px] text-muted-foreground m-0">
              {isEn
                ? 'All supervisors, salespeople, and pipeline records remain intact. Choose what happens to this zone:'
                : 'Les superviseurs, commerciaux et fiches du pipeline restent intacts. Choisissez le sort de cette zone :'}
            </p>
            <div className="space-y-1.5">
              <label className="flex items-start gap-2 rounded-md border border-border p-2 cursor-pointer hover:bg-secondary/30">
                <input
                  type="radio"
                  name="unassign-zone-mode"
                  checked={unassignZoneMode === 'vacant'}
                  onChange={() => setUnassignZoneMode('vacant')}
                  className="mt-0.5 cursor-pointer"
                />
                <div className="text-[11px]">
                  <span className="font-bold text-foreground block">
                    {isEn
                      ? 'Leave zone vacant (no designated Coordinator)'
                      : 'Laisser la zone vacante (sans Coordinateur désigné)'}
                  </span>
                  <span className="text-muted-foreground">
                    {isEn
                      ? 'The zone will appear in the unassigned zones dropdown for future assignment.'
                      : 'La zone deviendra sélectionnable dans la liste des zones sans Coordinateur.'}
                  </span>
                </div>
              </label>
              {otherCoords.length > 0 && (
                <label className="flex items-start gap-2 rounded-md border border-border p-2 cursor-pointer hover:bg-secondary/30">
                  <input
                    type="radio"
                    name="unassign-zone-mode"
                    checked={unassignZoneMode === 'interim'}
                    onChange={() => setUnassignZoneMode('interim')}
                    className="mt-0.5 cursor-pointer"
                  />
                  <div className="flex-1 text-[11px] space-y-1.5">
                    <span className="font-bold text-foreground block">
                      {isEn
                        ? 'Assign immediately as interim to another Coordinator'
                        : 'Confier immédiatement en intérim à un autre Coordinateur'}
                    </span>
                    {unassignZoneMode === 'interim' && (
                      <select
                        value={unassignInterimUid}
                        onChange={(e) => setUnassignInterimUid(e.target.value)}
                        className="h-8 w-full rounded-md border border-border bg-card px-2 text-[11.5px] font-medium text-foreground focus:border-primary focus:outline-none"
                      >
                        {otherCoords.map((c) => (
                          <option key={c.uid} value={c.uid}>
                            {c.name} —{' '}
                            {c.displaySegment || c.segment || (isEn ? 'Unassigned' : 'Sans zone')}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </label>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={unassigningZone}
                onClick={() => setUnassignZoneOpen(false)}
              >
                {isEn ? 'Cancel' : 'Annuler'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="danger"
                loading={unassigningZone}
                disabled={unassignZoneMode === 'interim' && !unassignInterimUid}
                onClick={() => void handleConfirmUnassignZone()}
              >
                {isEn ? 'Confirm Removal' : 'Confirmer le retrait'}
              </Button>
            </div>
          </div>
        )}

        {/* Formulaire de modification Segment & Zone */}
        <div className="rounded-lg border border-border p-3 bg-secondary/10 flex flex-col gap-2.5">
          <div className="text-[12px] font-bold text-foreground">
            {isEn ? 'Modify Segment & Zone' : 'Modifier le segment et la zone'}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="text-[10.5px] font-semibold text-muted-foreground block mb-0.5">
                {isEn ? 'Segment Name (Market) *' : 'Nom du segment (Marché) *'}
              </label>
              <input
                type="text"
                value={coordNewSegment}
                onChange={(e) => setCoordNewSegment(e.target.value)}
                placeholder="Ex: PME, SOHO, BTP…"
                className="h-8 w-full rounded-lg border border-border bg-card px-2.5 text-[12px] text-foreground focus:border-primary focus:outline-none uppercase"
              />
            </div>
            <div>
              <label className="text-[10.5px] font-semibold text-muted-foreground block mb-0.5">
                {isEn ? 'Geographic Zone *' : 'Zone géographique *'}
              </label>
              <input
                type="text"
                value={coordNewZone}
                onChange={(e) => setCoordNewZone(e.target.value)}
                placeholder="Ex: Littoral, Ouest, Centre…"
                className="h-8 w-full rounded-lg border border-border bg-card px-2.5 text-[12px] text-foreground focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <input
              type="checkbox"
              id="coord-propagate-cb"
              checked={coordPropagate}
              onChange={(e) => setCoordPropagate(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-border text-primary focus:ring-primary cursor-pointer"
            />
            <label
              htmlFor="coord-propagate-cb"
              className="text-[11px] font-medium text-foreground cursor-pointer select-none"
            >
              {isEn
                ? 'Propagate to subordinates and pipeline items (global renaming)'
                : 'Mettre à jour également les superviseurs et fiches actuelles (renommage global du segment)'}
            </label>
          </div>

          <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
            <span className="text-[10.5px] text-muted-foreground leading-tight">
              {coordPropagate
                ? isEn
                  ? 'Subordinates will inherit the new segment.'
                  : 'Les superviseurs et opportunités hériteront du nouveau segment.'
                : isEn
                  ? 'Only coordinator profile is updated (mutation/reassignment).'
                  : 'Seul le profil du Coordinateur est mis à jour (mutation/affectation locale).'}
            </span>
            <Button
              type="button"
              size="sm"
              variant="primary"
              loading={savingCoordinator}
              disabled={!coordNewSegment.trim()}
              onClick={() => void handleUpdateCoordinatorSegment()}
            >
              {isEn ? 'Save' : 'Enregistrer'}
            </Button>
          </div>
        </div>

        {/* Zones gérées par Intérim */}
        <div className="rounded-lg border border-amber-500/30 p-3 bg-amber-500/5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-bold text-amber-800 dark:text-amber-300">
              {isEn ? 'Interim Zones' : 'Zones gérées par Intérim'}
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/25">
              {isEn ? 'Watertight navigation' : 'Navigation étanche'}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground m-0">
            {isEn
              ? 'Assign an existing unassigned zone on an interim basis. The coordinator can switch between zones without data mixing.'
              : 'Affecter par intérim une zone existante sans Coordinateur désigné. Le coordinateur pourra commuter entre les zones sans aucun mélange.'}
          </p>

          {Array.isArray(activeCoordinator.interimSegments) &&
          activeCoordinator.interimSegments.length > 0 ? (
            <div className="space-y-1.5 pt-1">
              {activeCoordinator.interimSegments.map((it) => (
                <div
                  key={it.segment}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border text-[11.5px]"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-foreground">
                      {it.displaySegment || (it.zone ? `${it.segment} (${it.zone})` : it.segment)}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold border border-amber-500/25">
                      {isEn ? 'Active Interim' : 'Intérim actif'}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-compact-btn="true"
                    onClick={() => openRemoveInterimModal(it)}
                    disabled={savingInterim}
                    className="text-[11px] font-bold text-red-600 hover:text-red-700 dark:text-red-400 cursor-pointer px-2 py-0.5 rounded hover:bg-red-500/10"
                  >
                    {isEn ? 'Remove' : 'Retirer'}
                  </button>
                </div>
              ))}

              {interimRemoveTarget && (
                <div className="mt-2 rounded-xl border-2 border-red-500/40 bg-card p-3.5 shadow-elevation-2 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-bold text-foreground">
                      {isEn
                        ? `Remove interim: ${interimRemoveTarget.displaySegment}`
                        : `Retirer l’intérim : ${interimRemoveTarget.displaySegment}`}
                    </span>
                    <button
                      type="button"
                      data-compact-btn="true"
                      onClick={() => setInterimRemoveTarget(null)}
                      disabled={savingInterim}
                      className="text-muted-foreground hover:text-foreground cursor-pointer p-1 rounded"
                    >
                      <X size={13} />
                    </button>
                  </div>

                  <div className="space-y-2 text-[11.5px]">
                    <label
                      className={`flex items-start gap-2 rounded-lg border p-2.5 cursor-pointer ${
                        interimRemoveMode === 'reassign'
                          ? 'border-amber-500/50 bg-amber-500/5'
                          : 'border-border bg-card'
                      } ${otherCoords.length === 0 ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="radio"
                        name="interim-remove-mode"
                        checked={interimRemoveMode === 'reassign'}
                        disabled={otherCoords.length === 0}
                        onChange={() => setInterimRemoveMode('reassign')}
                        className="mt-0.5"
                      />
                      <div className="flex-1 space-y-1.5">
                        <div className="font-semibold text-foreground">
                          {isEn
                            ? 'Reassign this interim zone to another Coordinator'
                            : 'Réattribuer cette zone à un autre Coordinateur'}
                        </div>
                        {interimRemoveMode === 'reassign' && otherCoords.length > 0 && (
                          <select
                            value={interimReassignUid}
                            onChange={(e) => setInterimReassignUid(e.target.value)}
                            className="h-8 w-full rounded-lg border border-border bg-card px-2 text-[11.5px] text-foreground focus:border-amber-500 focus:outline-none"
                          >
                            {otherCoords.map((coord) => (
                              <option key={coord.uid} value={coord.uid}>
                                {coord.name} — {coord.displaySegment || coord.segment || 'N/D'}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2 rounded-lg border p-2.5 cursor-pointer ${
                        interimRemoveMode === 'close'
                          ? 'border-red-500/40 bg-red-500/5'
                          : 'border-border bg-card'
                      }`}
                    >
                      <input
                        type="radio"
                        name="interim-remove-mode"
                        checked={interimRemoveMode === 'close'}
                        onChange={() => setInterimRemoveMode('close')}
                        className="mt-0.5"
                      />
                      <div className="flex-1">
                        <div className="font-semibold text-foreground">
                          {isEn
                            ? 'Close interim without reassignment (new titular assigned)'
                            : 'Retirer sans réaffectation (fin d’intérim / reprise par un titulaire)'}
                        </div>
                        <div className="text-[10.5px] text-muted-foreground mt-0.5">
                          {isEn
                            ? 'No data (Supervisors, salespeople, opportunities, clients) will be deleted.'
                            : 'Aucune donnée (Superviseurs, commerciaux, opportunités, clients) ne sera supprimée.'}
                        </div>
                      </div>
                    </label>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      data-compact-btn="true"
                      onClick={() => setInterimRemoveTarget(null)}
                      disabled={savingInterim}
                      className="rounded-lg px-2.5 py-1 text-[11.5px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {isEn ? 'Cancel' : 'Annuler'}
                    </button>
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={savingInterim}
                      disabled={interimRemoveMode === 'reassign' && !interimReassignUid}
                      onClick={() => void handleConfirmRemoveInterim()}
                    >
                      {interimRemoveMode === 'reassign'
                        ? isEn
                          ? 'Confirm & Reassign'
                          : 'Confirmer et réattribuer'
                        : isEn
                          ? 'Confirm Removal'
                          : 'Confirmer le retrait'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-[11px] text-muted-foreground italic py-0.5">
              {isEn
                ? 'No interim segment currently assigned.'
                : 'Aucun segment d’intérim actuellement affecté.'}
            </div>
          )}

          {/* Affectation d'intérim sur zone vacante */}
          <div className="pt-2 border-t border-amber-500/20 flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[200px]">
              <label className="text-[10.5px] font-semibold text-muted-foreground block mb-1">
                {isEn
                  ? 'Vacant Zone (no Coordinator or Interim) *'
                  : 'Zone vacante (sans Coordinateur ni intérim) *'}
              </label>
              {selectableZones.length > 0 ? (
                <select
                  value={selectedInterimZoneKey}
                  onChange={(e) => setSelectedInterimZoneKey(e.target.value)}
                  className="h-8 w-full rounded-lg border border-border bg-card px-2.5 text-[12px] font-medium text-foreground focus:border-primary focus:outline-none"
                >
                  <option value="">
                    {isEn ? 'Select a vacant zone…' : 'Choisir une zone vacante…'}
                  </option>
                  {selectableZones.map((z) => (
                    <option key={z.displaySegment} value={z.displaySegment}>
                      {z.displaySegment} ({isEn ? 'Vacant' : 'Vacante'})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="rounded-lg border border-border bg-card px-3 py-1.5 text-[11px] text-muted-foreground">
                  {isEn
                    ? 'All existing zones in the organization are already covered (designated or interim).'
                    : 'Toutes les zones existantes de l’organisation sont déjà couvertes (titulaire ou intérim).'}
                </div>
              )}
            </div>
            <Button
              type="button"
              size="sm"
              variant="primary"
              loading={savingInterim}
              disabled={!selectedInterimZoneKey || selectableZones.length === 0}
              onClick={() => void handleAssignInterim()}
            >
              {isEn ? 'Assign Interim' : 'Affecter l’intérim'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
