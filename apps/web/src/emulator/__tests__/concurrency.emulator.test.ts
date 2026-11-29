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
})
