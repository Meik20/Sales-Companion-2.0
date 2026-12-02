'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { isAndroidWebViewRuntime } from '@/lib/geolocation'

export type VoiceInputStatus = 'idle' | 'listening' | 'transcribing'

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  isFinal: boolean
  0: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionErrorEventLike {
  error: string
}

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

function supportsMediaRecorder(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  )
}

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return ''
  }
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
}

export interface UseVoiceInputOptions {
  lang: 'fr' | 'en'
  getAuthToken: () => Promise<string | null>
  onTranscript: (text: string, isFinal: boolean) => void
}

export function useVoiceInput({ lang, getAuthToken, onTranscript }: UseVoiceInputOptions) {
  const [status, setStatus] = useState<VoiceInputStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [isSupported, setIsSupported] = useState(false)

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])

  useEffect(() => {
    setIsSupported(Boolean(getSpeechRecognitionCtor()) || supportsMediaRecorder())
  }, [])

  const stopMediaTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [])

  const cleanup = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null
        recognitionRef.current.onerror = null
        recognitionRef.current.onend = null
        recognitionRef.current.abort()
      } catch {
        // Ignorer si déjà arrêté
      }
      recognitionRef.current = null
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop()
      } catch {
        // Ignorer
      }
    }
    recorderRef.current = null
    chunksRef.current = []
    stopMediaTracks()
  }, [stopMediaTracks])

  useEffect(() => cleanup, [cleanup])

  const startMediaRecorder = useCallback(async () => {
    if (!supportsMediaRecorder()) {
      setError(
        lang === 'en'
          ? 'Voice input is not supported in this browser.'
          : 'La saisie vocale n’est pas prise en charge sur ce navigateur.'
      )
      setStatus('idle')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []

      const mimeType = pickAudioMimeType()
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream)

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data)
        }
      }

      recorder.onstop = async () => {
        stopMediaTracks()
        const collected = chunksRef.current
        chunksRef.current = []
        recorderRef.current = null

        if (collected.length === 0) {
          setStatus('idle')
          return
        }

        const finalType = mimeType || collected[0]?.type || 'audio/webm'
        const blob = new Blob(collected, { type: finalType })
        if (blob.size === 0) {
          setStatus('idle')
          return
        }

        setStatus('transcribing')
        try {
          const token = await getAuthToken()
          if (!token) {
            throw new Error(lang === 'en' ? 'Session expired.' : 'Session expirée.')
          }

          const ext = finalType.includes('mp4') ? 'm4a' : finalType.includes('ogg') ? 'ogg' : 'webm'
          const form = new FormData()
          form.append('audio', blob, `voice.${ext}`)
          form.append('lang', lang)

          const res = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: form
          })
          const payload = (await res.json().catch(() => ({}))) as { text?: string; error?: string }

          if (!res.ok || !payload.text) {
            throw new Error(
              payload.error ||
                (lang === 'en'
                  ? 'Could not transcribe your voice message.'
                  : 'Impossible de transcrire le message vocal.')
            )
          }

          onTranscript(payload.text, true)
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : lang === 'en'
                ? 'Voice transcription failed.'
                : 'Échec de la transcription vocale.'
          )
        } finally {
          setStatus('idle')
        }
      }

      recorderRef.current = recorder
      recorder.start()
      setStatus('listening')
    } catch (err) {
      stopMediaTracks()
      setStatus('idle')
      const domName = err instanceof DOMException ? err.name : ''
      if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
        setError(
          lang === 'en'
            ? 'Microphone permission denied. Allow microphone access in settings.'
            : 'Permission micro refusée. Autorisez le microphone dans les paramètres.'
        )
      } else {
        setError(
          lang === 'en'
            ? 'Microphone unavailable on this device.'
            : 'Microphone indisponible sur cet appareil.'
        )
      }
    }
  }, [getAuthToken, lang, onTranscript, stopMediaTracks])

  const start = useCallback(() => {
    if (status !== 'idle') return
    setError(null)

    const RecognitionCtor = getSpeechRecognitionCtor()
    // Dans Android WebView (APK), SpeechRecognition échoue souvent sur not-allowed / service-not-allowed
    // sans déclencher onPermissionRequest(AUDIO_CAPTURE). On passe directement par MediaRecorder (getUserMedia).
    if (!RecognitionCtor || (isAndroidWebViewRuntime() && supportsMediaRecorder())) {
      void startMediaRecorder()
      return
    }

    try {
      const recognition = new RecognitionCtor()
      recognition.lang = lang === 'en' ? 'en-US' : 'fr-FR'
      recognition.interimResults = true
      recognition.continuous = false
      recognition.maxAlternatives = 1

      let finishedWithFallback = false

      recognition.onresult = (event) => {
        let combined = ''
        let hasFinal = false
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i]
          if (!item) continue
          combined += item[0]?.transcript ?? ''
          if (item.isFinal) hasFinal = true
        }
        const cleaned = combined.trim()
        if (cleaned) {
          onTranscript(cleaned, hasFinal)
        }
      }

      recognition.onerror = (event) => {
        const code = event.error
        if (code === 'aborted' || code === 'no-speech') {
          return
        }
        // Si SpeechRecognition est bloqué/indisponible alors que MediaRecorder est supporté,
        // on bascule automatiquement vers getUserMedia + /api/ai/transcribe.
        if (
          (code === 'service-not-allowed' ||
            code === 'network' ||
            code === 'not-allowed' ||
            code === 'audio-capture') &&
          supportsMediaRecorder()
        ) {
          finishedWithFallback = true
          recognitionRef.current = null
          void startMediaRecorder()
          return
        }
        if (code === 'not-allowed' || code === 'audio-capture') {
          setError(
            lang === 'en'
              ? 'Microphone access blocked. Check app/browser permissions.'
              : 'Accès au micro bloqué. Vérifiez les permissions de l’app/navigateur.'
          )
        } else {
          setError(
            lang === 'en'
              ? 'Voice recognition unavailable right now.'
              : 'Reconnaissance vocale indisponible pour le moment.'
          )
        }
      }

      recognition.onend = () => {
        recognitionRef.current = null
        if (!finishedWithFallback) {
          setStatus('idle')
        }
      }

      recognitionRef.current = recognition
      recognition.start()
      setStatus('listening')
    } catch {
      recognitionRef.current = null
      if (supportsMediaRecorder()) {
        void startMediaRecorder()
      } else {
        setError(
          lang === 'en'
            ? 'Could not start voice dictation.'
            : 'Impossible de démarrer la dictée vocale.'
        )
        setStatus('idle')
      }
    }
  }, [lang, onTranscript, startMediaRecorder, status])

  const stop = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        setStatus('idle')
      }
      return
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop()
    }
  }, [])

  const toggle = useCallback(() => {
    if (status === 'listening') {
      stop()
    } else if (status === 'idle') {
      start()
    }
  }, [start, status, stop])

  const clearError = useCallback(() => setError(null), [])

  return {
    status,
    error,
    isSupported,
    start,
    stop,
    toggle,
    clearError
  }
}
