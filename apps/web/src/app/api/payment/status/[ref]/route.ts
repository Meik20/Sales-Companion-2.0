import { NextRequest, NextResponse } from 'next/server'
import { adminDb, adminAuth } from '@/lib/firebase-admin'
import { campayGetTransaction } from '@/lib/campay'
import { FieldValue } from 'firebase-admin/firestore'
import { lookupPlan } from '@/lib/payment-plans'
import { PLAN_LIMITS } from '@sales-companion/shared'

/**
 * GET /api/payment/status/[ref]
 * Vérifie le statut d'un paiement CAMPAY et met à jour le plan si succès.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ ref: string }> }) {
  try {
    const { ref: externalRef } = await params

    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
    }

    let callerUid: string
    let callerRole: string | undefined
    try {
      const decoded = await adminAuth.verifyIdToken(token)
      callerUid = decoded.uid
      callerRole = decoded.role as string | undefined
    } catch {
      return NextResponse.json({ error: 'Token invalide' }, { status: 401 })
    }

    // Récupérer la transaction en base
    const paymentDoc = await adminDb.collection('payments').doc(externalRef).get()
    const paymentData = paymentDoc.data()
    if (!paymentDoc.exists || !paymentData) {
      return NextResponse.json({ error: 'Transaction introuvable' }, { status: 404 })
    }

    // Vérifier les droits : l'utilisateur propriétaire ou un admin
    if (paymentData.userId !== callerUid && callerRole !== 'admin') {
      return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
    }

    // Si déjà traité, retourner directement
    if (paymentData.status === 'SUCCESSFUL') {
      return NextResponse.json({ status: 'SUCCESSFUL', plan: paymentData.plan })
    }
    if (paymentData.status === 'FAILED') {
      return NextResponse.json({ status: 'FAILED' })
    }

    // Interroger CAMPAY pour le statut actuel
    const campayStatus = await campayGetTransaction(paymentData.campayRef)

    if (campayStatus.status === 'SUCCESSFUL') {
      // ── Vérification de cohérence du montant et de la transaction ──
      const expectedAmount = Number(paymentData.amount)
      const receivedAmount = Number(campayStatus.amount)
      if (!isNaN(expectedAmount) && !isNaN(receivedAmount) && receivedAmount < expectedAmount) {
        console.error('[payment/status] 🚨 Discordance de montant détectée:', {
          externalRef,
          expectedAmount,
          receivedAmount
        })
        await adminDb.collection('payments').doc(externalRef).update({
          status: 'AMOUNT_MISMATCH',
          amountPaid: campayStatus.amount,
          updatedAt: FieldValue.serverTimestamp()
        })
        return NextResponse.json(
          { error: 'Montant payé insuffisant ou incohérent', status: 'AMOUNT_MISMATCH' },
          { status: 400 }
        )
      }

      const planInfo = lookupPlan(paymentData.plan)
      const { calculateSubscriptionExpiry } = await import('@/lib/subscription')
      const expiresAt = calculateSubscriptionExpiry()

      // ── Upgrade atomique (User + Payment) via batch ──────────────────────
      const batch = adminDb.batch()
      batch.update(adminDb.collection('users').doc(paymentData.userId), {
        plan: paymentData.plan,
        dailyLimit: planInfo?.dailyLimit ?? PLAN_LIMITS.enterprise,
        isBillingOwner: true,
        lastRenewalAlertKey: null,
        subscriptionStartedAt: FieldValue.serverTimestamp(),
        subscriptionExpiresAt: expiresAt.toISOString(),
        subscriptionExpired: false,
        updatedAt: FieldValue.serverTimestamp()
      })

      batch.update(adminDb.collection('payments').doc(externalRef), {
        status: 'SUCCESSFUL',
        amountPaid: campayStatus.amount,
        updatedAt: FieldValue.serverTimestamp()
      })

      await batch.commit()

      // ── Propagation automatique à l'équipe ────────────────────────────────
      try {
        const { syncTeamMemberPlans } = await import('@/lib/sync-team-plan')
        await syncTeamMemberPlans(paymentData.userId, paymentData.plan, {
          subscriptionExpiresAt: expiresAt.toISOString(),
          subscriptionStartedAt: new Date().toISOString(),
          subscriptionExpired: false
        })
      } catch (syncErr) {
        console.error('[payment/status] sync team plan failed (non-blocking):', syncErr)
      }

      return NextResponse.json({ status: 'SUCCESSFUL', plan: paymentData.plan })
    }

    if (campayStatus.status === 'FAILED') {
      await adminDb.collection('payments').doc(externalRef).update({
        status: 'FAILED',
        updatedAt: FieldValue.serverTimestamp()
      })
      return NextResponse.json({ status: 'FAILED' })
    }

    // Toujours en attente
    return NextResponse.json({ status: 'PENDING' })
  } catch (error) {
    console.error('[payment/status]', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
