import { NextRequest, NextResponse } from 'next/server'
import { runRenewalReminders, type RenewalReminderSlot } from '@/lib/renewal-reminders'

/**
 * Handler partagé pour les crons de relance d'abonnement (Vercel Hobby : 1 exécution/jour par route).
 * Sécurité stricte : CRON_SECRET exigé uniquement via en-tête HTTP (Authorization Bearer ou x-cron-key).
 */
export async function handleRenewalCronRequest(
  request: NextRequest,
  slot: RenewalReminderSlot
): Promise<NextResponse> {
  try {
    const cronSecret = process.env.CRON_SECRET
    if (!cronSecret) {
      console.error(
        `[cron/renewal-reminders/${slot}] CRON_SECRET absent de la configuration.`
      )
      return NextResponse.json(
        { message: 'Service non disponible : configuration manquante.' },
        { status: 503 }
      )
    }

    const providedSecret =
      request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
      request.headers.get('x-cron-key')

    if (!providedSecret || providedSecret !== cronSecret) {
      return NextResponse.json({ message: 'Non autorisé' }, { status: 401 })
    }

    const result = await runRenewalReminders(slot)
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      ...result
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erreur interne'
    console.error(`[cron/renewal-reminders/${slot}]`, err)
    return NextResponse.json({ message: msg }, { status: 500 })
  }
}
