import { describe, it, expect, vi } from 'vitest'
import { PLAN_LIMITS } from '@sales-companion/shared'
import {
  buildRevokedOrgUserUpdate,
  syncRevokedUserAuthState,
  detachMemberPipelineAndAssignments
} from '../org-revocation.service'

describe('org-revocation.service', () => {
  it('resets all organization fields and downgrades user to independent FREE plan', () => {
    const now = new Date('2026-12-09T12:00:00Z')
    const payload = buildRevokedOrgUserUpdate({
      revokedFromOrgCode: 'SC-CM-TEST1',
      revokedByUid: 'sm-1',
      previousRole: 'team_manager',
      now
    })

    expect(payload.role).toBe('independent')
    expect(payload.orgRole).toBeNull()
    expect(payload.orgCode).toBeNull()
    expect(payload.managerUid).toBeNull()
    expect(payload.seniorManagerUid).toBeNull()
    expect(payload.linkedManagerUids).toEqual([])
    expect(payload.segment).toBeNull()
    expect(payload.zone).toBeNull()
    expect(payload.displaySegment).toBeNull()
    expect(payload.interimSegments).toEqual([])
    expect(payload.observedSegments).toEqual([])
    expect(payload.segments).toEqual([])
    expect(payload.customRoleLabel).toBeNull()
    expect(payload.plan).toBe('free')
    expect(payload.dailyLimit).toBe(PLAN_LIMITS.free)
    expect(payload.dailyUsed).toBe(0)
    expect(payload.subscriptionExpiresAt).toBeNull()
    expect(payload.planExpiresAt).toBeNull()
    expect(payload.subscriptionExpired).toBe(false)
    expect(payload.active).toBe(true)
    expect(payload.revokedFromOrgCode).toBe('SC-CM-TEST1')
    expect(payload.revokedPreviousRole).toBe('team_manager')
    expect(payload.revokedByUid).toBe('sm-1')
  })

  it('synchronizes Firebase Auth claims to independent and revokes refresh tokens', async () => {
    const adminAuth = {
      updateUser: vi.fn().mockResolvedValue(undefined),
      setCustomUserClaims: vi.fn().mockResolvedValue(undefined),
      revokeRefreshTokens: vi.fn().mockResolvedValue(undefined)
    }

    await syncRevokedUserAuthState(adminAuth, 'user-123')

    expect(adminAuth.updateUser).toHaveBeenCalledWith('user-123', { disabled: false })
    expect(adminAuth.setCustomUserClaims).toHaveBeenCalledWith('user-123', {
      role: 'independent',
      orgRole: null,
      orgCode: null,
      segment: null
    })
    expect(adminAuth.revokeRefreshTokens).toHaveBeenCalledWith('user-123')
  })

  it('detaches active pipeline ownership, unassigns non-concluded deals, and cleans targets/assignments', async () => {
    const activeUpdate = vi.fn().mockResolvedValue(undefined)
    const concludedUpdate = vi.fn().mockResolvedValue(undefined)
    const assignDelete = vi.fn().mockResolvedValue(undefined)
    const targetDelete = vi.fn().mockResolvedValue(undefined)

    const adminDb = {
      collection: (col: string) => ({
        where: (_f: string, _op: string, val: string) => ({
          where: (_f2: string, _op2: string, val2: string) => ({
            get: vi.fn().mockImplementation(async () => {
              if (col === 'pipeline' && val2 === 'rep-1') {
                return {
                  docs: [
                    {
                      id: 'deal-active',
                      ref: { update: activeUpdate },
                      data: () => ({ status: 'prospection', userId: 'rep-1', assignedTo: 'rep-1' })
                    },
                    {
                      id: 'deal-won',
                      ref: { update: concludedUpdate },
                      data: () => ({ status: 'conclue', userId: 'rep-1', assignedTo: 'rep-1' })
                    }
                  ]
                }
              }
              if (col === 'team_assignments' && val2 === 'acc-1') {
                return { docs: [{ id: 'a1', ref: { delete: assignDelete } }] }
              }
              if (col === 'teamTargets' && val2 === 'rep-1') {
                return { docs: [{ id: 't1', ref: { delete: targetDelete } }] }
              }
              return { docs: [] }
            })
          })
        })
      })
    }

    const res = await detachMemberPipelineAndAssignments({
      adminDb,
      managerUid: 'tm-1',
      memberUid: 'rep-1',
      accessId: 'acc-1'
    })

    expect(res.pipelineUnassigned).toBe(1)
    expect(res.assignmentsDeleted).toBe(1)
    expect(res.targetsDeleted).toBe(1)
    expect(activeUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'tm-1',
        previousUserId: 'rep-1',
        assignedTo: null,
        unassignedReason: 'member_revoked'
      })
    )
    expect(concludedUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'tm-1',
        previousUserId: 'rep-1'
      })
    )
    expect(concludedUpdate).not.toHaveBeenCalledWith(
      expect.objectContaining({ assignedTo: null })
    )
  })
})
