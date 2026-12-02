import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useVoiceInput } from '../useVoiceInput'

describe('useVoiceInput', () => {
  const originalSpeech = (window as unknown as Record<string, unknown>).SpeechRecognition
  const originalWebkitSpeech = (window as unknown as Record<string, unknown>).webkitSpeechRecognition
  const originalMediaRecorder = globalThis.MediaRecorder
  const originalMediaDevices = navigator.mediaDevices

  beforeEach(() => {
    delete (window as unknown as Record<string, unknown>).SpeechRecognition
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
  })

  afterEach(() => {
    ;(window as unknown as Record<string, unknown>).SpeechRecognition = originalSpeech
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = originalWebkitSpeech
    globalThis.MediaRecorder = originalMediaRecorder
    Object.defineProperty(navigator, 'mediaDevices', {
      value: originalMediaDevices,
      configurable: true
    })
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('streams interim and final transcripts live via continuous SpeechRecognition', () => {
    const onTranscript = vi.fn()
    const recognitionMock = {
      lang: '',
      interimResults: false,
      continuous: false,
      maxAlternatives: 1,
      onresult: null as ((e: any) => void) | null,
      onerror: null as ((e: any) => void) | null,
      onend: null as (() => void) | null,
      start: vi.fn(),
      stop: vi.fn(() => {
        recognitionMock.onend?.()
      }),
      abort: vi.fn()
    }

    function FakeSpeechRecognition() {
      return recognitionMock
    }

    ;(window as unknown as Record<string, unknown>).SpeechRecognition = FakeSpeechRecognition

    const { result } = renderHook(() =>
      useVoiceInput({
        lang: 'fr',
        getAuthToken: vi.fn().mockResolvedValue('tok'),
        onTranscript
      })
    )

    act(() => {
      result.current.start()
    })

    expect(result.current.status).toBe('listening')
    expect(recognitionMock.lang).toBe('fr-FR')
    expect(recognitionMock.continuous).toBe(true)
    expect(recognitionMock.interimResults).toBe(true)

    // Mot intermédiaire pendant que l'utilisateur parle
    act(() => {
      recognitionMock.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: false, 0: { transcript: 'Script appel' } }]
      })
    })
    expect(onTranscript).toHaveBeenCalledWith('Script appel', false)

    // Résultat final
    act(() => {
      recognitionMock.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: true, 0: { transcript: 'Script appel BTP' } }]
      })
      recognitionMock.onend?.()
    })
    expect(onTranscript).toHaveBeenCalledWith('Script appel BTP', true)
    expect(result.current.status).toBe('idle')
  })

  it('streams live partial chunks then final transcript via MediaRecorder fallback', async () => {
    const onTranscript = vi.fn()
    const stopTrack = vi.fn()

    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrack }]
        })
      },
      configurable: true
    })

    const recorderMock = {
      state: 'inactive' as 'inactive' | 'recording',
      ondataavailable: null as ((e: any) => void) | null,
      onstop: null as (() => void | Promise<void>) | null,
      start: vi.fn(() => {
        recorderMock.state = 'recording'
      }),
      stop: vi.fn(() => {
        recorderMock.state = 'inactive'
        recorderMock.ondataavailable?.({
          data: new Blob(['b'.repeat(300)], { type: 'audio/webm' })
        })
        void recorderMock.onstop?.()
      })
    }

    const FakeMediaRecorder = Object.assign(
      function FakeMediaRecorderCtor() {
        return recorderMock
      },
      { isTypeSupported: vi.fn(() => true) }
    )
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder)

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ text: 'Relance client' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ text: 'Relance client WhatsApp' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      )
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() =>
      useVoiceInput({
        lang: 'fr',
        getAuthToken: vi.fn().mockResolvedValue('tok-123'),
        onTranscript
      })
    )

    await act(async () => {
      result.current.start()
    })
    expect(recorderMock.start).toHaveBeenCalledWith(2200)
    expect(result.current.status).toBe('listening')

    // Segment reçu en cours de parole -> transcription live intermédiaire (isFinal: false)
    await act(async () => {
      recorderMock.ondataavailable?.({
        data: new Blob(['a'.repeat(320)], { type: 'audio/webm' })
      })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onTranscript).toHaveBeenCalledWith('Relance client', false)

    // Arrêt -> transcription finale (isFinal: true)
    await act(async () => {
      recorderMock.stop()
    })

    expect(stopTrack).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(onTranscript).toHaveBeenCalledWith('Relance client WhatsApp', true)
    expect(result.current.status).toBe('idle')
  })

  it('prefers MediaRecorder directly inside Android WebView even when SpeechRecognition exists', async () => {
    const onTranscript = vi.fn()
    const originalUA = navigator.userAgent
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
      configurable: true
    })

    const speechStartSpy = vi.fn()
    function FakeSpeechRecognition() {
      return {
        lang: '',
        interimResults: false,
        continuous: false,
        maxAlternatives: 1,
        onresult: null,
        onerror: null,
        onend: null,
        start: speechStartSpy,
        stop: vi.fn(),
        abort: vi.fn()
      }
    }
    ;(window as unknown as Record<string, unknown>).SpeechRecognition = FakeSpeechRecognition

    const getUserMediaSpy = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop: vi.fn() }]
    })
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: getUserMediaSpy },
      configurable: true
    })

    const recorderMock = {
      state: 'inactive' as 'inactive' | 'recording',
      ondataavailable: null as ((e: any) => void) | null,
      onstop: null as (() => void | Promise<void>) | null,
      start: vi.fn(() => {
        recorderMock.state = 'recording'
      }),
      stop: vi.fn()
    }
    vi.stubGlobal(
      'MediaRecorder',
      Object.assign(
        function FakeMediaRecorderCtor() {
          return recorderMock
        },
        { isTypeSupported: vi.fn(() => true) }
      )
    )

    try {
      const { result } = renderHook(() =>
        useVoiceInput({
          lang: 'fr',
          getAuthToken: vi.fn().mockResolvedValue('tok-123'),
          onTranscript
        })
      )

      await act(async () => {
        result.current.start()
      })

      expect(speechStartSpy).not.toHaveBeenCalled()
      expect(getUserMediaSpy).toHaveBeenCalledWith({ audio: true })
      expect(recorderMock.start).toHaveBeenCalledWith(2200)
      expect(result.current.status).toBe('listening')
    } finally {
      Object.defineProperty(navigator, 'userAgent', {
        value: originalUA,
        configurable: true
      })
    }
  })
})
