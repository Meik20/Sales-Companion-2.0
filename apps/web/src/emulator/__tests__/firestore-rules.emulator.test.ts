import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment
} from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const PROJECT_ID = 'sales-companion-emulator-rules'
const RULES_PATH = resolve(__dirname, '../../../../../firestore/rules/firestore.rules')

let testEnv: RulesTestEnvironment

describe('Firestore Security Rules (Emulator)', () => {
  beforeAll(async () => {
    const [host, portStr] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':')
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules: readFileSync(RULES_PATH, 'utf8'),
        host,
        port: Number(portStr) || 8080
      }
    })
  })

  afterAll(async () => {
    if (testEnv) await testEnv.cleanup()
  })

  beforeEach(async () => {
    await testEnv.clearFirestore()
  })

  it('allows valid independent onboarding and blocks privilege escalation on users/{uid}', async () => {
    const aliceCtx = testEnv.authenticatedContext('alice')
    const aliceDb = aliceCtx.firestore()

    // Valid independent user creation
    await assertSucceeds(
      setDoc(doc(aliceDb, 'users', 'alice'), {
        uid: 'alice',
        email: 'alice@example.com',
        role: 'independent',
        plan: 'free',
        active: false,
        activated: false,
        dailyLimit: 10,
        country: 'CM'
      })
    )

    // Cannot self-update sensitive server-managed fields
    await assertFails(updateDoc(doc(aliceDb, 'users', 'alice'), { plan: 'enterprise' }))
    await assertFails(updateDoc(doc(aliceDb, 'users', 'alice'), { role: 'admin' }))
    await assertFails(updateDoc(doc(aliceDb, 'users', 'alice'), { orgRole: 'senior_manager' }))
    await assertFails(updateDoc(doc(aliceDb, 'users', 'alice'), { orgCode: 'SC-CM-99999' }))
    await assertFails(updateDoc(doc(aliceDb, 'users', 'alice'), { active: true }))

    // Cannot create user with role=admin or orgRole=senior_manager
    const bobCtx = testEnv.authenticatedContext('bob')
    const bobDb = bobCtx.firestore()
    await assertFails(
      setDoc(doc(bobDb, 'users', 'bob'), {
        uid: 'bob',
        role: 'admin',
        plan: 'free',
        active: false,
        activated: false,
        country: 'CM'
      })
    )
    await assertFails(
      setDoc(doc(bobDb, 'users', 'bob'), {
        uid: 'bob',
        role: 'manager',
        orgRole: 'senior_manager',
        plan: 'free',
        active: false,
        activated: false,
        country: 'CM'
      })
    )
  })

  it('blocks all client reads and writes on orgInvites', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'orgInvites', 'TOKEN-123'), {
        orgCode: 'SC-CM-AAAAA',
        used: false
      })
    })

    const unauthDb = testEnv.unauthenticatedContext().firestore()
    const authDb = testEnv.authenticatedContext('user-1').firestore()

    await assertFails(getDoc(doc(unauthDb, 'orgInvites', 'TOKEN-123')))
    await assertFails(getDoc(doc(authDb, 'orgInvites', 'TOKEN-123')))
    await assertFails(
      setDoc(doc(authDb, 'orgInvites', 'TOKEN-NEW'), { orgCode: 'SC-CM-AAAAA' })
    )
  })

  it('blocks direct client writes on crm_clients, customer_calls, customer_tickets, clients create, and organisations create/delete', async () => {
    const authDb = testEnv.authenticatedContext('mgr-1').firestore()

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'mgr-1'), {
        uid: 'mgr-1',
        role: 'manager',
        orgRole: 'team_manager',
        orgCode: 'SC-CM-ORG1',
        plan: 'pro',
        active: true,
        subscriptionExpired: false
      })
    })

    await assertFails(
      setDoc(doc(authDb, 'crm_clients', 'c1'), { managerUid: 'mgr-1', name: 'Acme' })
    )
    await assertFails(
      setDoc(doc(authDb, 'customer_calls', 'call-1'), { managerUid: 'mgr-1' })
    )
    await assertFails(
      setDoc(doc(authDb, 'customer_tickets', 'tkt-1'), { managerUid: 'mgr-1' })
    )
    await assertFails(
      setDoc(doc(authDb, 'clients', 'cl-1'), { managerUid: 'mgr-1', name: 'Client' })
    )
    await assertFails(
      setDoc(doc(authDb, 'organisations', 'SC-CM-NEW'), { companyName: 'Test' })
    )
    await assertFails(deleteDoc(doc(authDb, 'organisations', 'SC-CM-ORG1')))
  })

  it('enforces multi-tenant isolation on pipeline and restricts support_agent to concluded deals of linked managers', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore()
      await setDoc(doc(adminDb, 'users', 'tm-a'), {
        uid: 'tm-a',
        role: 'manager',
        orgRole: 'team_manager',
        orgCode: 'SC-CM-ORGA',
        plan: 'pro',
        active: true
      })
      await setDoc(doc(adminDb, 'users', 'tm-b'), {
        uid: 'tm-b',
        role: 'manager',
        orgRole: 'team_manager',
        orgCode: 'SC-CM-ORGB',
        plan: 'pro',
        active: true
      })
      await setDoc(doc(adminDb, 'users', 'sup-a'), {
        uid: 'sup-a',
        role: 'support_agent',
        orgCode: 'SC-CM-ORGA',
        managerUid: 'tm-a',
        linkedManagerUids: ['tm-a'],
        active: true
      })
      await setDoc(doc(adminDb, 'pipeline', 'deal-a-prosp'), {
        userId: 'rep-a',
        managerUid: 'tm-a',
        orgCode: 'SC-CM-ORGA',
        status: 'prospection'
      })
      await setDoc(doc(adminDb, 'pipeline', 'deal-a-conclue'), {
        userId: 'rep-a',
        managerUid: 'tm-a',
        orgCode: 'SC-CM-ORGA',
        status: 'conclue'
      })
      await setDoc(doc(adminDb, 'pipeline', 'deal-b-conclue'), {
        userId: 'rep-b',
        managerUid: 'tm-b',
        orgCode: 'SC-CM-ORGB',
        status: 'conclue'
      })
    })

    const tmADb = testEnv.authenticatedContext('tm-a').firestore()
    const supADb = testEnv.authenticatedContext('sup-a').firestore()

    // TM A can read own org deal, cannot read TM B org deal
    await assertSucceeds(getDoc(doc(tmADb, 'pipeline', 'deal-a-prosp')))
    await assertFails(getDoc(doc(tmADb, 'pipeline', 'deal-b-conclue')))

    // Support agent A can read concluded deal for linked TM A, CANNOT read prospection deal or Org B deal
    await assertSucceeds(getDoc(doc(supADb, 'pipeline', 'deal-a-conclue')))
    await assertFails(getDoc(doc(supADb, 'pipeline', 'deal-a-prosp')))
    await assertFails(getDoc(doc(supADb, 'pipeline', 'deal-b-conclue')))
  })
})
