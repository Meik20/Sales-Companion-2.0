import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { initializeApp, getApps, deleteApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'

const PROJECT_ID = 'sales-companion-emulator-concurrency'

let app: App
let db: Firestore

describe('Firestore Transactional Concurrency (Emulator)', () => {
  beforeAll(() => {
    process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'
    for (const existing of getApps()) {
      void deleteApp(existing)
    }
    app = initializeApp({ projectId: PROJECT_ID }, 'concurrency-test')
    db = getFirestore(app)
  })

  afterAll(async () => {
    await deleteApp(app)
  })

  beforeEach(async () => {
    // Clean up test collections
    for (const col of ['orgInvites', 'payment_transactions', 'users', 'pipeline', 'clients']) {
      const snap = await db.collection(col).get()
      if (!snap.empty) {
        const batch = db.batch()
        snap.docs.forEach((d) => batch.delete(d.ref))
        await batch.commit()
      }
    }
  })

  it('prevents double consumption of a single-use orgInvite token under concurrent transactions', async () => {
    const inviteRef = db.collection('orgInvites').doc('INVITE-CONC-1')
    await inviteRef.set({
      orgCode: 'SC-CM-TEST1',
      used: false,
      usedBy: null
    })

    const claimInvite = (uid: string) =>
      db.runTransaction(async (tx) => {
        const snap = await tx.get(inviteRef)
        const data = snap.data()
        if (!data || data.used) {
          throw new Error('TOKEN_ALREADY_USED')
        }
        tx.update(inviteRef, { used: true, usedBy: uid })
        return uid
      })

    const results = await Promise.allSettled([claimInvite('user-1'), claimInvite('user-2')])
    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')

    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)

    const finalSnap = await inviteRef.get()
    expect(finalSnap.data()?.used).toBe(true)
  })

  it('processes concurrent payment webhook completions idempotently without double-crediting', async () => {
    const userRef = db.collection('users').doc('payer-1')
    const txRef = db.collection('payment_transactions').doc('tx-conc-1')

    await userRef.set({ uid: 'payer-1', plan: 'free', activationCount: 0 })
    await txRef.set({ uid: 'payer-1', plan: 'pro', status: 'PENDING', amount: 15000 })

    const processWebhook = () =>
      db.runTransaction(async (tx) => {
        const txSnap = await tx.get(txRef)
        const txData = txSnap.data()
        if (!txData || txData.status === 'SUCCESSFUL') {
          return { alreadyProcessed: true }
        }
        const userSnap = await tx.get(userRef)
        const currentCount = Number(userSnap.data()?.activationCount ?? 0)
        tx.update(txRef, { status: 'SUCCESSFUL' })
        tx.update(userRef, { plan: txData.plan, activationCount: currentCount + 1 })
        return { alreadyProcessed: false }
      })

    const [r1, r2] = await Promise.all([processWebhook(), processWebhook()])
    const processedCount = [r1, r2].filter((r) => !r.alreadyProcessed).length
    const idempotentCount = [r1, r2].filter((r) => r.alreadyProcessed).length

    expect(processedCount).toBe(1)
    expect(idempotentCount).toBe(1)

    const finalUser = await userRef.get()
    expect(finalUser.data()?.plan).toBe('pro')
    expect(finalUser.data()?.activationCount).toBe(1)
  })

  it('archives a concluded pipeline deal to clients atomically without duplicates under concurrency', async () => {
    const dealRef = db.collection('pipeline').doc('deal-conc-1')
    const clientRef = db.collection('clients').doc('client-from-deal-conc-1')

    await dealRef.set({
      managerUid: 'tm-1',
      companyName: 'Acme SARL',
      status: 'conclue',
      archived: false
    })

    const archiveDeal = () =>
      db.runTransaction(async (tx) => {
        const snap = await tx.get(dealRef)
        const data = snap.data()
        if (!data || data.archived) {
          return { skipped: true }
        }
        tx.set(clientRef, {
          managerUid: data.managerUid,
          companyName: data.companyName,
          sourcePipelineId: snap.id
        })
        tx.update(dealRef, { archived: true })
        return { skipped: false }
      })

    const [a1, a2] = await Promise.all([archiveDeal(), archiveDeal()])
    expect([a1, a2].filter((r) => !r.skipped)).toHaveLength(1)
    expect([a1, a2].filter((r) => r.skipped)).toHaveLength(1)

    const clientsSnap = await db
      .collection('clients')
      .where('sourcePipelineId', '==', 'deal-conc-1')
      .get()
    expect(clientsSnap.size).toBe(1)
  })

  it('prevents concurrent double-activation of the same team_accesses link', async () => {
    const accessRef = db.collection('team_accesses').doc('acc-conc-1')
    await accessRef.set({
      managerUid: 'tm-1',
      role: 'member',
      activated: false,
      firebaseUid: null
    })

    const activateLink = (uid: string) =>
      db.runTransaction(async (tx) => {
        const snap = await tx.get(accessRef)
        const data = snap.data()
        if (!data || data.activated) {
          throw new Error('ALREADY_ACTIVATED')
        }
        tx.update(accessRef, { activated: true, firebaseUid: uid })
        return uid
      })

    const results = await Promise.allSettled([activateLink('rep-1'), activateLink('rep-2')])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1)
  })

  it('enforces strict daily AI quota cap under 5 concurrent requests', async () => {
    const userRef = db.collection('users').doc('ai-user-1')
    const dailyLimit = 10
    await userRef.set({ uid: 'ai-user-1', plan: 'pro', dailyUsed: 9, dailyLimit })

    const consumeAiCredit = () =>
      db.runTransaction(async (tx) => {
        const snap = await tx.get(userRef)
        const current = Number(snap.data()?.dailyUsed ?? 0)
        if (current >= dailyLimit) {
          throw new Error('QUOTA_EXCEEDED')
        }
        tx.update(userRef, { dailyUsed: current + 1 })
        return current + 1
      })

    const results = await Promise.allSettled([
      consumeAiCredit(),
      consumeAiCredit(),
      consumeAiCredit(),
      consumeAiCredit(),
      consumeAiCredit()
    ])

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(4)

    const finalSnap = await userRef.get()
    expect(finalSnap.data()?.dailyUsed).toBe(10)
  })

  it('prevents concurrent double-promotion of the same team member', async () => {
    const memberRef = db.collection('users').doc('member-conc-1')
    await memberRef.set({
      uid: 'member-conc-1',
      role: 'member',
      orgRole: null,
      managerUid: 'tm-1'
    })

    const promoteMember = (smUid: string) =>
      db.runTransaction(async (tx) => {
        const snap = await tx.get(memberRef)
        const data = snap.data()
        if (!data || data.role === 'manager') {
          throw new Error('ALREADY_PROMOTED')
        }
        tx.update(memberRef, {
          role: 'manager',
          orgRole: 'team_manager',
          seniorManagerUid: smUid
        })
        return smUid
      })

    const results = await Promise.allSettled([promoteMember('sm-1'), promoteMember('sm-2')])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1)
  })
})
