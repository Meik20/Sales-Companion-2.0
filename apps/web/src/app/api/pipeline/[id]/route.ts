export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'

async function getAdminModules() {
  const { adminDb, adminAuth } = await import('@/lib/firebase-admin')
  return { adminDb, adminAuth }
}

async function canAccessPipelineItem(
  userId: string,
  itemData: any,
  userData?: any,
  adminDb?: any
): Promise<boolean> {
  if (!itemData) return false
  if (
    itemData.userId === userId ||
    itemData.managerUid === userId ||
    itemData.seniorManagerUid === userId ||
    itemData.assignedTo === userId
  ) {
    return true
  }
  if (userData?.role === 'admin') return true
  if (
    userData?.role === 'manager' &&
    userData?.orgRole === 'executive' &&
    userData?.orgCode &&
    itemData.orgCode === userData.orgCode
  ) {
    return true
  }
  if (
    userData?.role === 'manager' &&
    userData?.orgRole === 'senior_manager' &&
    userData?.orgCode
  ) {
    if (itemData.seniorManagerUid === userId) {
      return true
    }
    if (adminDb && itemData.managerUid) {
      try {
        const mgrDoc = await adminDb.collection('users').doc(itemData.managerUid).get()
        if (
          mgrDoc.exists &&
          mgrDoc.data()?.orgCode === userData.orgCode &&
          mgrDoc.data()?.seniorManagerUid === userId
        ) {
          return true
        }
      } catch (e) {
        console.warn('[canAccessPipelineItem] manager check failed:', e)
      }
    }
  }
  return false
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const { adminDb, adminAuth } = await getAdminModules()

    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) return NextResponse.json({ message: 'Non authentifié' }, { status: 401 })

    let userId: string
    try {
      const decoded = await adminAuth.verifyIdToken(token)
      userId = decoded.uid
    } catch {
      return NextResponse.json({ message: 'Token invalide' }, { status: 401 })
    }

    const doc = await adminDb.collection('pipeline').doc(id).get()
    if (!doc.exists) return NextResponse.json({ message: 'Non trouvé' }, { status: 404 })

    const userDoc = await adminDb.collection('users').doc(userId).get()
    const userData = userDoc.data()
    const data = doc.data() || {}

    if (!(await canAccessPipelineItem(userId, data, userData, adminDb))) {
      return NextResponse.json({ message: 'Accès refusé' }, { status: 403 })
    }

    return NextResponse.json({ id: doc.id, ...data })
  } catch (error) {
    console.error('[pipeline/[id]/GET] Error:', error)
    return NextResponse.json({ message: 'Erreur serveur' }, { status: 500 })
  }
}

import { pipelineStatuses } from '@sales-companion/shared'
import { z } from 'zod'
import { parseJsonBody } from '@/lib/api-validation'
import { executeWithIdempotency } from '@/lib/idempotency'

const pipelineUpdateSchema = z
  .object({
    status: z.enum(pipelineStatuses).optional(),
    companyName: z.string().min(1).optional(),
    companySector: z.string().nullable().optional(),
    companyCity: z.string().nullable().optional(),
    companyRegion: z.string().nullable().optional(),
    companyQuarter: z.string().nullable().optional(),
    companyPhone: z.string().nullable().optional(),
    companyEmail: z.string().nullable().optional(),
    region: z.string().nullable().optional(),
    quarter: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
    email: z.string().nullable().optional(),
    note: z.string().optional(),
    notes: z.string().optional(),
    nextAction: z.string().optional(),
    nextDate: z.string().nullable().optional(),
    estimatedDeal: z.number().nullable().optional(),
    amount: z.number().nullable().optional(),
    lineCount: z.number().int().min(1).max(100000).optional(),
    currency: z.string().optional(),
    probability: z.number().min(0).max(100).nullable().optional(),
    priority: z.enum(['low', 'medium', 'high']).optional(),
    stage: z.number().nullable().optional(),
    tags: z.array(z.string()).optional(),
    lossReason: z.string().nullable().optional(),
    lossNotes: z.string().nullable().optional(),
    reactivationDate: z.string().nullable().optional(),
    lostAt: z.unknown().optional()
  })
  .strict()

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const { adminDb, adminAuth } = await getAdminModules()

    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) return NextResponse.json({ message: 'Non authentifié' }, { status: 401 })

    let userId: string
    try {
      const decoded = await adminAuth.verifyIdToken(token)
      userId = decoded.uid
    } catch {
      return NextResponse.json({ message: 'Token invalide' }, { status: 401 })
    }

    const doc = await adminDb.collection('pipeline').doc(id).get()
    if (!doc.exists) return NextResponse.json({ message: 'Non trouvé' }, { status: 404 })

    const userDoc = await adminDb.collection('users').doc(userId).get()
    const userData = userDoc.data()
    const data = doc.data() || {}

    if (userData?.role === 'manager' && userData?.orgRole === 'executive') {
      return NextResponse.json(
        { message: 'Un Responsable Exécutif est en lecture seule.' },
        { status: 403 }
      )
    }

    if (!(await canAccessPipelineItem(userId, data, userData, adminDb))) {
      return NextResponse.json({ message: 'Accès refusé' }, { status: 403 })
    }

    const parsedBody = await parseJsonBody(
      request,
      pipelineUpdateSchema,
      'Données invalides ou champs non autorisés'
    )
    if (!parsedBody.ok) return parsedBody.response

    return executeWithIdempotency(adminDb, request, userId, `pipeline_put_${id}`, async () => {
      const cleanData: Record<string, any> = { ...parsedBody.data }

      // Normalisation & validation des coordonnées de contact
      const rawPhone =
        cleanData.companyPhone !== undefined ? cleanData.companyPhone : cleanData.phone
      if (rawPhone !== undefined) {
        const trimmedPhone = typeof rawPhone === 'string' ? rawPhone.trim() : ''
        const normalizedPhone = trimmedPhone || null
        cleanData.companyPhone = normalizedPhone
        cleanData.phone = normalizedPhone
      }

      const rawEmail =
        cleanData.companyEmail !== undefined ? cleanData.companyEmail : cleanData.email
      if (rawEmail !== undefined) {
        const trimmedEmail = typeof rawEmail === 'string' ? rawEmail.trim() : ''
        if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
          return {
            statusCode: 400,
            body: { message: 'Format d’adresse email invalide.' }
          }
        }
        const normalizedEmail = trimmedEmail || null
        cleanData.companyEmail = normalizedEmail
        cleanData.email = normalizedEmail
      }

      if (cleanData.companyCity !== undefined) {
        const trimmedCity = typeof cleanData.companyCity === 'string' ? cleanData.companyCity.trim() : ''
        cleanData.companyCity = trimmedCity || null
      }

      const rawQuarter =
        cleanData.companyQuarter !== undefined ? cleanData.companyQuarter : cleanData.quarter
      if (rawQuarter !== undefined) {
        const trimmedQuarter = typeof rawQuarter === 'string' ? rawQuarter.trim() : ''
        const normalizedQuarter = trimmedQuarter || null
        cleanData.companyQuarter = normalizedQuarter
        cleanData.quarter = normalizedQuarter
      }

      const rawRegion =
        cleanData.companyRegion !== undefined ? cleanData.companyRegion : cleanData.region
      if (rawRegion !== undefined) {
        const trimmedRegion = typeof rawRegion === 'string' ? rawRegion.trim() : ''
        const normalizedRegion = trimmedRegion || null
        cleanData.companyRegion = normalizedRegion
        cleanData.region = normalizedRegion
      }

      if (cleanData.companySector !== undefined) {
        const trimmedSector =
          typeof cleanData.companySector === 'string' ? cleanData.companySector.trim() : ''
        cleanData.companySector = trimmedSector || null
      }

      const isConcluded = cleanData.status === 'conclue' || cleanData.status === 'conclusion'
      if (isConcluded && !data.concludedAt) {
        cleanData.concludedAt = new Date()
      }
      const isLost = cleanData.status === 'perdue' || cleanData.status === 'lost'
      if (isLost && !data.lostAt) {
        cleanData.lostAt = new Date()
      }

      await doc.ref.update({ ...cleanData, updatedAt: new Date() })

      // Traçabilité automatique dans le journal d'activité lors d'un enrichissement de contact
      const contactChanges: string[] = []
      const prevPhone = (data.companyPhone || data.phone || '').toString().trim()
      const prevEmail = (data.companyEmail || data.email || '').toString().trim()
      const prevCity = (data.companyCity || '').toString().trim()
      const prevQuarter = (data.companyQuarter || data.quarter || '').toString().trim()
      const prevSector = (data.companySector || '').toString().trim()

      if (cleanData.companyPhone !== undefined && (cleanData.companyPhone || '') !== prevPhone) {
        contactChanges.push(
          cleanData.companyPhone
            ? `Téléphone ${prevPhone ? 'mis à jour' : 'complété'} : ${cleanData.companyPhone}`
            : 'Téléphone supprimé'
        )
      }
      if (cleanData.companyEmail !== undefined && (cleanData.companyEmail || '') !== prevEmail) {
        contactChanges.push(
          cleanData.companyEmail
            ? `Email ${prevEmail ? 'mis à jour' : 'complété'} : ${cleanData.companyEmail}`
            : 'Email supprimé'
        )
      }
      if (cleanData.companyCity !== undefined && (cleanData.companyCity || '') !== prevCity) {
        contactChanges.push(
          cleanData.companyCity
            ? `Ville ${prevCity ? 'mise à jour' : 'complétée'} : ${cleanData.companyCity}`
            : 'Ville supprimée'
        )
      }
      if (cleanData.companyQuarter !== undefined && (cleanData.companyQuarter || '') !== prevQuarter) {
        contactChanges.push(
          cleanData.companyQuarter
            ? `Quartier ${prevQuarter ? 'mis à jour' : 'complété'} : ${cleanData.companyQuarter}`
            : 'Quartier supprimé'
        )
      }
      if (cleanData.companySector !== undefined && (cleanData.companySector || '') !== prevSector) {
        contactChanges.push(
          cleanData.companySector
            ? `Secteur ${prevSector ? 'mis à jour' : 'complété'} : ${cleanData.companySector}`
            : 'Secteur supprimé'
        )
      }

      if (contactChanges.length > 0) {
        const actorName =
          (userData?.name as string | undefined) ||
          (userData?.displayName as string | undefined) ||
          (userData?.email as string | undefined) ||
          'Commercial'
        doc.ref
          .collection('activities')
          .add({
            type: 'note',
            summary: `Coordonnées enrichies (${contactChanges.join(' · ')})`,
            authorUid: userId,
            authorName: actorName,
            createdAt: new Date()
          })
          .catch((actErr: unknown) => {
            console.warn('[pipeline/[id]/PUT] contact activity log failed:', actErr)
          })
      }

      // Propagation temps réel vers le Senior Manager :
      // on met à jour lastPipelineUpdate sur le document organisation.
      const orgCode = (data.orgCode || userData?.orgCode) as string | undefined
      if (orgCode) {
        adminDb
          .collection('organisations')
          .doc(orgCode)
          .update({ lastPipelineUpdate: new Date().toISOString() })
          .catch((orgErr: unknown) => {
            console.warn('[pipeline/[id]/PUT] lastPipelineUpdate write failed:', orgErr)
          })
      }

      // Si l'opportunité est conclue (ou l'était déjà et qu'on modifie son montant / informations),
      // on synchronise immédiatement la base clients
      if (isConcluded || data.status === 'conclue' || data.status === 'conclusion') {
        try {
          const { syncPipelineItemToClient } = await import('@/lib/clients-sync')
          await syncPipelineItemToClient(adminDb, id, { ...data, ...cleanData })
        } catch (err) {
          console.error('[pipeline/[id]/PUT] Erreur lors de la synchronisation client:', err)
        }
      }

      const updated = await doc.ref.get()
      return {
        statusCode: 200,
        body: { id: updated.id, ...updated.data() }
      }
    })
  } catch (error) {
    console.error('[pipeline/[id]/PUT] Error:', error)
    return NextResponse.json({ message: 'Erreur serveur' }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const { adminDb, adminAuth } = await getAdminModules()

    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) return NextResponse.json({ message: 'Non authentifié' }, { status: 401 })

    let userId: string
    try {
      const decoded = await adminAuth.verifyIdToken(token)
      userId = decoded.uid
    } catch {
      return NextResponse.json({ message: 'Token invalide' }, { status: 401 })
    }

    const doc = await adminDb.collection('pipeline').doc(id).get()
    if (!doc.exists) return NextResponse.json({ message: 'Non trouvé' }, { status: 404 })

    const userDoc = await adminDb.collection('users').doc(userId).get()
    const userData = userDoc.data()
    const data = doc.data() || {}

    if (userData?.role === 'manager' && userData?.orgRole === 'executive') {
      return NextResponse.json(
        { message: 'Un Responsable Exécutif est en lecture seule.' },
        { status: 403 }
      )
    }

    if (!(await canAccessPipelineItem(userId, data, userData, adminDb))) {
      return NextResponse.json({ message: 'Accès refusé' }, { status: 403 })
    }

    await doc.ref.delete()

    // Propagation temps réel vers l'organisation si orgCode présent
    const orgCode = (data?.orgCode || userData?.orgCode) as string | undefined
    if (orgCode) {
      adminDb
        .collection('organisations')
        .doc(orgCode)
        .update({ lastPipelineUpdate: new Date().toISOString() })
        .catch(() => {})
    }

    return NextResponse.json({ success: true, id })
  } catch (error) {
    console.error('[pipeline/[id]/DELETE] Error:', error)
    return NextResponse.json({ message: 'Erreur serveur' }, { status: 500 })
  }
}

