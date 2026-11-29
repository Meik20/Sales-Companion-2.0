import { NextRequest, NextResponse } from 'next/server'
import { type ZodType } from 'zod'

export type ParsedBodyResult<T> =
  | { ok: true; data: T; raw: unknown }
  | { ok: false; response: NextResponse }

/**
 * Parse et valide le corps JSON d'une requête API avec un schéma Zod.
 * Retourne une réponse 400 structurée uniforme en cas d'échec.
 */
export async function parseJsonBody<T>(
  request: NextRequest,
  schema: ZodType<T>,
  errorMessage = 'Données de requête invalides'
): Promise<ParsedBodyResult<T>> {
  const raw = await request.json().catch(() => null)
  if (raw === null || typeof raw !== 'object') {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Corps JSON invalide', message: 'Corps JSON invalide' },
        { status: 400 }
      )
    }
  }

  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: errorMessage,
          message: errorMessage,
          details: parsed.error.flatten()
        },
        { status: 400 }
      )
    }
  }

  return { ok: true, data: parsed.data, raw }
}
