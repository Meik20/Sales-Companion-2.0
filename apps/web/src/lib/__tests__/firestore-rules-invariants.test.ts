import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const RULES_PATH = path.resolve(__dirname, '../../../../../firestore/rules/firestore.rules')

describe('firestore.rules security invariants', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf8')

  it('denies all client reads and writes on orgInvites', () => {
    const match = rules.match(/match \/orgInvites\/\{inviteId\}\s*\{([\s\S]*?)\}/)
    expect(match).not.toBeNull()
    expect(match![1]).toContain('allow read, write: if false;')
  })

  it('denies all client writes on server-owned CRM collections (crm_clients, customer_calls, customer_tickets)', () => {
    for (const col of ['crm_clients', 'customer_calls', 'customer_tickets']) {
      const regex = new RegExp(`match \\/${col}\\/\\{[^}]+\\}\\s*\\{([\\s\\S]*?)\\n\\s*\\}`)
      const match = rules.match(regex)
      expect(match, `Missing rule block for ${col}`).not.toBeNull()
      expect(match![1]).toContain('allow write: if false;')
    }
  })

  it('denies client creation on clients and organisations', () => {
    const clientsMatch = rules.match(/match \/clients\/\{clientId\}\s*\{([\s\S]*?)\n\s*\}/)
    expect(clientsMatch).not.toBeNull()
    expect(clientsMatch![1]).toContain('allow create: if false;')

    const orgsMatch = rules.match(/match \/organisations\/\{orgCode\}\s*\{([\s\S]*?)\n\s*\}/)
    expect(orgsMatch).not.toBeNull()
    expect(orgsMatch![1]).toContain('allow create, delete: if false;')
  })

  it('protects server-managed user fields from client writes', () => {
    const usersMatch = rules.match(/match \/users\/\{uid\}\s*\{([\s\S]*?)\n\s*\}/)
    expect(usersMatch).not.toBeNull()
    for (const field of ['role', 'orgRole', 'orgCode', 'plan', 'dailyLimit', 'active', 'activated']) {
      expect(usersMatch![1]).toContain(`'${field}'`)
    }
  })
})
