import { NextRequest, NextResponse } from 'next/server'
import { adminAuth, adminDb } from '@/lib/firebase-admin'
import { checkRateLimit, checkRateLimitByUser, getClientIp } from '@/lib/rate-limit'

const MAX_AUDIO_BYTES = 10 * 1024 * 1024 // 10 MB max par note vocale

async function transcribeWithGroq(
  apiKey: string,
  audioBlob: Blob,
  fileName: string,
  lang: 'fr' | 'en'
): Promise<string | null> {
  const models = ['whisper-large-v3-turbo', 'whisper-large-v3']

  for (const model of models) {
    try {
      const form = new FormData()
      form.append('file', audioBlob, fileName)
      form.append('model', model)
      form.append('language', lang)
      form.append('response_format', 'json')

      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`
        },
        body: form
      })

      if (!res.ok) {
        console.warn(`[AI Transcribe] Groq ${model} error: ${res.status}`)
        continue
      }

      const data = (await res.json()) as { text?: string }
      const text = data.text?.trim()
      if (text) return text
    } catch (err) {
      console.warn(`[AI Transcribe] Groq ${model} fetch failed:`, err)
    }
  }

  return null
}

async function transcribeWithGemini(
  apiKey: string,
  audioBuffer: Buffer,
  mimeType: string,
  lang: 'fr' | 'en'
): Promise<string | null> {
  const models = ['gemini-flash-latest', 'gemini-1.5-flash']
  const base64Audio = audioBuffer.toString('base64')
  const prompt =
    lang === 'en'
      ? 'Transcribe this voice message verbatim in English (or French if spoken in French). Return only the plain transcript without quotes or commentary.'
      : 'Transcris ce message vocal mot pour mot en français (ou en anglais s’il est parlé en anglais). Renvoie uniquement le texte transcrit sans guillemets ni commentaire.'

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: mimeType || 'audio/webm',
                    data: base64Audio
                  }
                }
              ]
            }
          ],
          generationConfig: { temperature: 0.1, maxOutputTokens: 512 }
        })
      })

      if (!res.ok) {
        console.warn(`[AI Transcribe] Gemini ${model} error: ${res.status}`)
        continue
      }

      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[]
      }
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
      if (text) return text
    } catch (err) {
      console.warn(`[AI Transcribe] Gemini ${model} fetch failed:`, err)
    }
  }

  return null
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request)
    const ipLimit = await checkRateLimit(ip, {
      limit: 60,
      windowMs: 60 * 1000,
      scope: 'ai-transcribe'
    })
    if (!ipLimit.success) {
      return NextResponse.json(
        { error: 'Trop de requêtes. Veuillez patienter une minute.' },
        { status: 429 }
      )
    }

    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
    }

    let uid: string
    try {
      const decoded = await adminAuth.verifyIdToken(token)
      uid = decoded.uid
    } catch {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
    }

    const userLimit = await checkRateLimitByUser(uid, {
      limit: 45,
      windowMs: 60 * 1000,
      scope: 'ai-transcribe'
    })
    if (!userLimit.success) {
      return NextResponse.json(
        { error: 'Limite de requêtes atteinte pour votre compte.' },
        { status: 429 }
      )
    }

    const userDoc = await adminDb.collection('users').doc(uid).get()
    const userData = userDoc.data() || {}
    if (userData.plan === 'free') {
      return NextResponse.json(
        { error: 'Fonctionnalité réservée aux abonnements payants.' },
        { status: 403 }
      )
    }

    const formData = await request.formData()
    const audioField = formData.get('audio')
    const rawLang = String(formData.get('lang') ?? 'fr').toLowerCase()
    const lang: 'fr' | 'en' = rawLang.startsWith('en') ? 'en' : 'fr'

    if (!(audioField instanceof Blob) || audioField.size === 0) {
      return NextResponse.json({ error: 'Aucun fichier audio reçu.' }, { status: 400 })
    }

    if (audioField.size > MAX_AUDIO_BYTES) {
      return NextResponse.json({ error: 'Enregistrement trop volumineux (max 10 Mo).' }, { status: 413 })
    }

    const fileName =
      audioField instanceof File && audioField.name ? audioField.name : 'voice-note.webm'
    const mimeType = (audioField.type || 'audio/webm').split(';')[0] || 'audio/webm'

    const groqKey =
      process.env.GROQ_API_KEY ||
      ((await adminDb.collection('config').doc('admin').get()).data()?.groq_api_key as
        | string
        | undefined)

    if (groqKey) {
      const text = await transcribeWithGroq(groqKey, audioField, fileName, lang)
      if (text) return NextResponse.json({ text })
    }

    const geminiKey = process.env.GEMINI_API_KEY ?? ''
    if (geminiKey) {
      const arrayBuf = await audioField.arrayBuffer()
      const text = await transcribeWithGemini(
        geminiKey,
        Buffer.from(arrayBuf),
        mimeType,
        lang
      )
      if (text) return NextResponse.json({ text })
    }

    return NextResponse.json(
      { error: 'Service de transcription vocale temporairement indisponible.' },
      { status: 503 }
    )
  } catch (error) {
    console.error('[AI Transcribe] Server error:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
