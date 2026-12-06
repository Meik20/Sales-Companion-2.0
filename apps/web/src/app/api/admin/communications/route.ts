export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { verifyAdminCached } from '@/lib/api-admin-auth'
import {
  BROADCAST_CATEGORIES,
  archiveAdminBroadcast,
  createAdminBroadcast,
  hasTargetedCriteria,
  listAdminBroadcasts,
  previewBroadcastAudience,
  type BroadcastAudience,
  type BroadcastCategory,
  type BroadcastPriority
} from '@/lib/admin-broadcasts'
import { runRenewalReminders } from '@/lib/renewal-reminders'

function handleAdminAuthError(err: unknown) {
  const msg = err instanceof Error ? err.message : ''
  if (msg === 'unauthenticated') {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }
  if (msg === 'forbidden') {
    return NextResponse.json({ error: 'Accès administrateur requis' }, { status: 403 })
  }
  console.error('[api/admin/communications]', err)
  return NextResponse.json({ error: 'Erreur interne' }, { status: 500 })
}

export async function GET(request: NextRequest) {
  try {
    const token = request.headers.get('authorization')?.split(' ')[1] ?? null
    await verifyAdminCached(token)

    const broadcasts = await listAdminBroadcasts(40)
    return NextResponse.json({ broadcasts })
  } catch (err) {
    return handleAdminAuthError(err)
  }
}

export async function POST(request: NextRequest) {
  try {
    const token = request.headers.get('authorization')?.split(' ')[1] ?? null
    const adminUid = await verifyAdminCached(token)

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) {
      return NextResponse.json({ error: 'Requête invalide' }, { status: 400 })
    }

    if (body.action === 'preview') {
      const audience = (body.audience as BroadcastAudience | undefined) ?? { mode: 'all' }
      const preview = await previewBroadcastAudience(audience)
      return NextResponse.json(preview)
    }

    if (body.action === 'trigger_renewal_check') {
      const slot = body.slot === 'evening' ? 'evening' : 'morning'
      const dryRun = body.dryRun !== false
      const summary = await runRenewalReminders(slot, { dryRun })
      return NextResponse.json({ success: true, dryRun, summary })
    }

    const rawCategory = String(body.category || 'information') as BroadcastCategory
    const category: BroadcastCategory = BROADCAST_CATEGORIES.includes(rawCategory)
      ? rawCategory
      : 'information'

    const rawPriority = String(body.priority || 'normal')
    const priority: BroadcastPriority =
      rawPriority === 'urgent' || rawPriority === 'important' ? rawPriority : 'normal'

    const titleFr = typeof body.titleFr === 'string' ? body.titleFr.trim() : ''
    const messageFr = typeof body.messageFr === 'string' ? body.messageFr.trim() : ''
    if (!titleFr || !messageFr) {
      return NextResponse.json(
        { error: 'Le titre et le message sont obligatoires.' },
        { status: 400 }
      )
    }

    const audience = (body.audience as BroadcastAudience | undefined) ?? { mode: 'all' }
    if (audience.mode === 'targeted' && !hasTargetedCriteria(audience)) {
      return NextResponse.json(
        {
          error:
            'Sélectionnez au moins un critère de ciblage ou basculez en Diffusion générale (Tous).'
        },
        { status: 400 }
      )
    }

    const created = await createAdminBroadcast({
      adminUid,
      category,
      priority,
      titleFr,
      titleEn: typeof body.titleEn === 'string' ? body.titleEn.trim() : undefined,
      messageFr,
      messageEn: typeof body.messageEn === 'string' ? body.messageEn.trim() : undefined,
      ctaLabelFr: typeof body.ctaLabelFr === 'string' ? body.ctaLabelFr.trim() : null,
      ctaLabelEn: typeof body.ctaLabelEn === 'string' ? body.ctaLabelEn.trim() : null,
      ctaLink: typeof body.ctaLink === 'string' ? body.ctaLink.trim() : null,
      audience,
      showBanner: Boolean(body.showBanner),
      sendEmail: Boolean(body.sendEmail),
      expiresAt: typeof body.expiresAt === 'string' && body.expiresAt ? body.expiresAt : null
    })

    return NextResponse.json({ success: true, broadcast: created }, { status: 201 })
  } catch (err) {
    return handleAdminAuthError(err)
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const token = request.headers.get('authorization')?.split(' ')[1] ?? null
    await verifyAdminCached(token)

    const body = (await request.json().catch(() => null)) as { id?: string } | null
    if (!body?.id) {
      return NextResponse.json({ error: 'Identifiant requis' }, { status: 400 })
    }

    const ok = await archiveAdminBroadcast(body.id)
    if (!ok) {
      return NextResponse.json({ error: 'Communication introuvable' }, { status: 404 })
    }

    return NextResponse.json({ success: true, id: body.id })
  } catch (err) {
    return handleAdminAuthError(err)
  }
}
