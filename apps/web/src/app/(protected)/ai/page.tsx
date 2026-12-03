'use client'

import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useProspectingCountry } from '@/hooks/useProspectingCountry'
import { useTranslation } from '@/providers/I18nProvider'
import { routes } from '@/constants/routes'
import {
  COUNTRY_FRENCH_IN,
  COUNTRY_FRENCH_MARKET_ADJECTIVE
} from '@sales-companion/shared'
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Loader2,
  Mic,
  RotateCcw,
  SendHorizontal,
  Sparkles,
  Square,
  X,
  Zap
} from 'lucide-react'
import {
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  addDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp
} from 'firebase/firestore'
import { firestore } from '@/services/firebase/client'
import { AiFormattedMessage } from '@/components/ui/AiFormattedMessage'
import { ScIcon } from '@/components/ui/ScIcon'
import { useVoiceInput } from '@/features/ai/hooks/useVoiceInput'
import { classifyAiPromptIntent, type AiPromptIntent } from '@/lib/ai-intent'

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
}

export default function AIAssistantPage() {
  const { user } = useCurrentUser()
  const { lang } = useTranslation()
  const countryCode = useProspectingCountry()
  const countryIn = COUNTRY_FRENCH_IN[countryCode] || 'au Cameroun'
  const countryAdjective = COUNTRY_FRENCH_MARKET_ADJECTIVE[countryCode] || 'camerounais'
  const isEn = lang === 'en'

  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingIntent, setLoadingIntent] = useState<AiPromptIntent>('coaching')
  const [initialLoading, setInitialLoading] = useState(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const baseInputBeforeVoiceRef = useRef<string>('')

  const getGreetingMessage = useCallback(
    (): Message => ({
      id: 'welcome-msg',
      role: 'assistant',
      content: isEn
        ? 'Hello! I am your AI Sales Companion 2.0. I can help you with prospecting, finding verified companies in our database, and drafting outreach pitches. How can I help you today?'
        : `Bonjour ! Je suis votre Companion IA 2.0. Je peux vous aider avec la recherche d’entreprises vérifiées, la préparation de pitchs et votre prospection commerciale ${countryIn}. Comment puis-je vous aider ?`,
      timestamp: new Date()
    }),
    [isEn, countryIn]
  )

  const quickPrompts = useMemo(
    () =>
      isEn
        ? [
            'Find 3 BTP companies to prospect',
            'Write a cold call opening script',
            'Draft a WhatsApp follow-up message'
          ]
        : [
            `3 entreprises BTP à prospecter ${countryIn}`,
            'Script d’appel à froid percutant',
            'Message WhatsApp de relance prospect'
          ],
    [isEn, countryIn]
  )

  const getAuthToken = useCallback(async () => {
    if (!user) return null
    return user.getIdToken()
  }, [user])

  const handleVoiceTranscript = useCallback((spoken: string, _isFinal: boolean) => {
    const prefix = baseInputBeforeVoiceRef.current.trim()
    const combined = prefix ? `${prefix} ${spoken}` : spoken
    setInput(combined)
  }, [])

  const voice = useVoiceInput({
    lang,
    getAuthToken,
    onTranscript: handleVoiceTranscript
  })

  const handleMicToggle = () => {
    if (voice.status === 'idle') {
      baseInputBeforeVoiceRef.current = input
    }
    voice.toggle()
  }

  // Auto-dimensionnement souple du textarea (1 à 4 lignes)
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
  }, [input])

  // Load chat history from Firestore on user load
  const currentUid = user?.uid
  useEffect(() => {
    if (!currentUid) return
    let isMounted = true

    async function loadHistory() {
      try {
        const q = query(
          collection(firestore, 'ai_conversations', currentUid!, 'messages'),
          orderBy('createdAt', 'asc'),
          limit(50)
        )
        const snap = await getDocs(q)
        if (!isMounted) return

        if (!snap.empty) {
          const loaded: Message[] = snap.docs.map((docSnap) => {
            const data = docSnap.data()
            return {
              id: docSnap.id,
              role: data.role as 'user' | 'assistant',
              content: data.content,
              timestamp: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date()
            }
          })
          setMessages(loaded)
        } else {
          setMessages([getGreetingMessage()])
        }
      } catch (err) {
        console.warn('[AI] Could not load chat history from Firestore:', err)
        if (isMounted) setMessages([getGreetingMessage()])
      } finally {
        if (isMounted) setInitialLoading(false)
      }
    }

    loadHistory()

    return () => {
      isMounted = false
    }
  }, [currentUid, getGreetingMessage])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  const resetChat = async () => {
    if (voice.status === 'listening') voice.stop()
    setMessages([getGreetingMessage()])
    setInput('')
    setLoading(false)

    if (user?.uid) {
      try {
        const snap = await getDocs(
          query(collection(firestore, 'ai_conversations', user.uid, 'messages'), limit(100))
        )
        const deletePromises = snap.docs.map((d) => deleteDoc(d.ref))
        await Promise.all(deletePromises)
      } catch (err) {
        console.warn('[AI] Error clearing conversation history in Firestore:', err)
      }
    }
  }

  const sendTextMessage = async (rawText: string) => {
    const trimmedInput = rawText.trim()
    if (!trimmedInput || !user || loading) return

    if (voice.status === 'listening') voice.stop()
    voice.clearError()

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: trimmedInput,
      timestamp: new Date()
    }
    setMessages((prev) => [...prev, userMessage])
    setInput('')
    baseInputBeforeVoiceRef.current = ''
    setLoadingIntent(classifyAiPromptIntent(trimmedInput, countryCode))
    setLoading(true)

    addDoc(collection(firestore, 'ai_conversations', user.uid, 'messages'), {
      role: 'user',
      content: trimmedInput,
      createdAt: serverTimestamp()
    }).catch((err) => console.warn('[AI] Could not persist user message:', err))

    try {
      const token = await user.getIdToken()
      const recentHistory = messages
        .filter((m) => m.id !== 'welcome-msg' && m.id !== '1')
        .slice(-6)
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }]
        }))

      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          message: trimmedInput,
          lang,
          history: recentHistory,
          country: countryCode
        })
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        if (response.status === 429 && errorData.message === 'Rate limit exceeded') {
          throw new Error(
            isEn
              ? 'Too many requests in a short time. Please wait a few seconds and try again.'
              : errorData.error ||
                  'Trop de requêtes en peu de temps. Veuillez patienter quelques secondes.'
          )
        }
        throw new Error(
          errorData.error || errorData.message || `Failed to get response (${response.status})`
        )
      }

      const data = await response.json()
      const assistantContent =
        data.reply ||
        data.response ||
        data.message ||
        (isEn
          ? 'Sorry, I could not process your request.'
          : "Désolé, je n'ai pas pu traiter votre demande.")

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: assistantContent,
        timestamp: new Date()
      }
      setMessages((prev) => [...prev, assistantMessage])

      addDoc(collection(firestore, 'ai_conversations', user.uid, 'messages'), {
        role: 'assistant',
        content: assistantContent,
        createdAt: serverTimestamp()
      }).catch((err) => console.warn('[AI] Could not persist assistant message:', err))
    } catch (error) {
      console.error('AI Chat error:', error)
      const errorMessage: Message = {
        id: (Date.now() + 2).toString(),
        role: 'assistant',
        content:
          error instanceof Error
            ? `${isEn ? 'Error' : 'Erreur'}: ${error.message}`
            : isEn
              ? 'Sorry, an error occurred. Please try again.'
              : 'Désolé, une erreur est survenue. Veuillez réessayer.',
        timestamp: new Date()
      }
      setMessages((prev) => [...prev, errorMessage])
    } finally {
      setLoading(false)
    }
  }

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    await sendTextMessage(input)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void sendTextMessage(input)
    }
  }

  const handleCopyReply = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800)
    } catch {
      // Clipboard indisponible
    }
  }

  if (!user || initialLoading) {
    return (
      <div className="flex h-[100dvh] items-center justify-center gap-2 bg-background px-4 text-sm text-foreground">
        <Loader2 size={18} className="animate-spin text-primary" />
        <span>{isEn ? 'Loading...' : 'Chargement...'}</span>
      </div>
    )
  }

  if (user.plan === 'free') {
    return (
      <div className="relative flex h-[100dvh] flex-col items-center justify-center bg-background px-6 text-center text-foreground">
        <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-elevation-1">
          <Bot size={36} strokeWidth={1.7} />
        </div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">
          {isEn ? 'AI Sales Companion 2.0' : 'Companion IA Commercial'}
        </h1>
        <p className="mt-3 mb-6 max-w-md text-sm leading-relaxed text-muted-foreground">
          {isEn
            ? 'The intelligent prospecting assistant is available on paid plans. Generate targeted outreach pitches and find verified leads faster.'
            : `L’assistant de prospection intelligent est réservé aux abonnements payants. Boostez vos ventes en générant des emails et scripts d’approche sur-mesure pour le marché ${countryAdjective}.`}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href={routes.search}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground hover:bg-secondary/70"
          >
            <ArrowLeft size={15} />
            <span>{isEn ? 'Back' : 'Retour'}</span>
          </Link>
          <Link
            href={routes.upgrade}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-elevation-1 hover:bg-primary/90"
          >
            <Zap size={15} />
            <span>{isEn ? 'View plans' : 'Voir les abonnements'}</span>
          </Link>
        </div>
      </div>
    )
  }

  const hasUserMessages = messages.some((m) => m.role === 'user')
  const canSend = Boolean(input.trim()) && !loading && voice.status !== 'transcribing'

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-background text-foreground">
      {/* ── En-tête fixe épuré ───────────────────────────────────────────── */}
      <header className="shrink-0 border-b border-border bg-card px-3 py-3 sm:px-5">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href={routes.search}
              aria-label={isEn ? 'Back to app' : 'Retour à la recherche'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-secondary/60 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <ArrowLeft size={16} />
            </Link>

            <div className="relative shrink-0">
              <ScIcon size={32} />
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-[#22c55e]"
              />
            </div>

            <div className="min-w-0">
              <h1 className="truncate font-heading text-sm font-semibold text-foreground sm:text-base">
                {isEn ? 'AI Sales Companion 2.0' : 'Companion IA 2.0'}
              </h1>
              <p className="truncate text-[11.5px] text-muted-foreground">
                {isEn
                  ? 'Real-time sales insights & prospecting'
                  : 'Prospection & coaching terrain en temps réel'}
              </p>
            </div>
          </div>

          {hasUserMessages && (
            <button
              type="button"
              data-compact-btn="true"
              onClick={resetChat}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-secondary/70 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-secondary hover:text-foreground cursor-pointer"
              title={isEn ? 'New conversation' : 'Nouvelle conversation'}
            >
              <RotateCcw size={13} />
              <span className="hidden sm:inline">{isEn ? 'New chat' : 'Nouvelle'}</span>
            </button>
          )}
        </div>
      </header>

      {/* ── Fil de messages scrollable ────────────────────────────────────── */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-4 sm:px-5">
        <div className="mx-auto flex max-w-3xl flex-col gap-3.5">
          {messages.map((msg) => {
            const isUser = msg.role === 'user'
            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div className="mb-1 hidden h-7 w-7 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary/10 text-primary sm:flex">
                    <Bot size={14} />
                  </div>
                )}

                <div
                  className={`group relative max-w-[88%] sm:max-w-[80%] px-4 py-3 text-[13.5px] leading-relaxed break-words shadow-2xs ${
                    isUser
                      ? 'rounded-2xl rounded-br-sm bg-[#2F5BEA] text-white'
                      : 'rounded-2xl rounded-bl-sm border border-border/80 bg-card text-foreground'
                  }`}
                >
                  {isUser ? (
                    <span className="whitespace-pre-wrap">{msg.content}</span>
                  ) : (
                    <>
                      <AiFormattedMessage content={msg.content} />
                      {msg.id !== 'welcome-msg' && (
                        <div className="mt-2 flex justify-end border-t border-border/50 pt-1.5">
                          <button
                            type="button"
                            data-compact-btn="true"
                            onClick={() => void handleCopyReply(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check size={11} className="text-[#22c55e]" />
                                <span className="text-[#22c55e]">
                                  {isEn ? 'Copied' : 'Copié'}
                                </span>
                              </>
                            ) : (
                              <>
                                <Copy size={11} />
                                <span>{isEn ? 'Copy' : 'Copier'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )
          })}

          {/* Suggestions rapides avant le 1er message */}
          {!hasUserMessages && !loading && (
            <div className="mt-1 flex flex-wrap gap-2">
              {quickPrompts.map((promptText) => (
                <button
                  key={promptText}
                  type="button"
                  data-compact-btn="true"
                  onClick={() => void sendTextMessage(promptText)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/8 px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15 cursor-pointer"
                >
                  <Sparkles size={12} className="shrink-0" />
                  <span>{promptText}</span>
                </button>
              ))}
            </div>
          )}

          {loading && (
            <div className="flex items-end justify-start gap-2">
              <div className="mb-1 hidden h-7 w-7 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary/10 text-primary sm:flex">
                <Bot size={14} />
              </div>
              <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-border/80 bg-card px-4 py-2.5 text-xs text-muted-foreground shadow-2xs">
                <Loader2 size={14} className="animate-spin text-primary shrink-0" />
                <span>
                  {loadingIntent === 'database_search'
                    ? isEn
                      ? 'Searching database & thinking...'
                      : 'Recherche dans la base & réflexion...'
                    : isEn
                      ? 'Thinking...'
                      : 'Réflexion en cours...'}
                </span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* ── Barre de saisie moderne style Pilule + Bouton Rond ─────────────── */}
      <footer className="shrink-0 border-t border-border/70 bg-card px-3 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom,0px))] sm:px-5">
        <div className="mx-auto max-w-3xl">
          {/* Statut vocal / erreur */}
          {(voice.status !== 'idle' || voice.error) && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-border bg-secondary/70 px-3 py-1.5 text-xs">
              {voice.error ? (
                <>
                  <span className="text-red-500 font-medium">{voice.error}</span>
                  <button
                    type="button"
                    data-compact-btn="true"
                    onClick={voice.clearError}
                    aria-label={isEn ? 'Close' : 'Fermer'}
                    className="rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </>
              ) : voice.status === 'listening' ? (
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-medium text-red-500">
                    <span className="h-2 w-2 rounded-full bg-red-500 animate-ping" />
                    {isEn ? 'Listening… Tap stop when finished' : 'Écoute en cours… Appuyez pour arrêter'}
                  </span>
                  <button
                    type="button"
                    data-compact-btn="true"
                    onClick={voice.stop}
                    className="rounded-full bg-red-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-red-500 hover:bg-red-500/25 cursor-pointer"
                  >
                    {isEn ? 'Stop' : 'Arrêter'}
                  </button>
                </div>
              ) : (
                <span className="inline-flex items-center gap-2 text-muted-foreground">
                  <Loader2 size={12} className="animate-spin text-primary" />
                  {isEn ? 'Transcribing audio…' : 'Transcription vocale…'}
                </span>
              )}
            </div>
          )}

          <form onSubmit={handleSendMessage} className="flex items-end gap-2">
            {/* Pilule arrondie regroupant champ de saisie + micro intégré */}
            <div className="flex flex-1 min-w-0 items-end gap-1.5 rounded-[26px] border border-border bg-background px-3.5 py-1.5 shadow-inner transition-colors focus-within:border-primary/60">
              <Sparkles
                size={16}
                className="mb-2.5 hidden shrink-0 text-primary/70 sm:block"
              />
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                disabled={loading || voice.status === 'transcribing'}
                placeholder={
                  isEn
                    ? 'Ask Sales Companion...'
                    : 'Posez votre question...'
                }
                aria-label={isEn ? 'Message input' : 'Message à l’assistant'}
                className="flex-1 min-w-0 max-h-[120px] resize-none border-0 bg-transparent py-2 text-[14px] leading-snug text-foreground placeholder:text-muted-foreground/80 focus:outline-none"
              />

              {voice.isSupported && (
                <button
                  type="button"
                  data-compact-btn="true"
                  onClick={handleMicToggle}
                  disabled={loading || voice.status === 'transcribing'}
                  aria-label={
                    voice.status === 'listening'
                      ? isEn
                        ? 'Stop voice input'
                        : 'Arrêter la dictée vocale'
                      : isEn
                        ? 'Start voice input'
                        : 'Dicter un message vocal'
                  }
                  title={
                    voice.status === 'listening'
                      ? isEn
                        ? 'Stop recording'
                        : 'Arrêter l’enregistrement'
                      : isEn
                        ? 'Voice input'
                        : 'Saisie vocale'
                  }
                  className={`mb-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all cursor-pointer ${
                    voice.status === 'listening'
                      ? 'bg-red-500/20 text-red-500 ring-2 ring-red-500/40 animate-pulse'
                      : voice.status === 'transcribing'
                        ? 'bg-secondary text-primary'
                        : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                  }`}
                >
                  {voice.status === 'listening' ? (
                    <Square size={14} fill="currentColor" />
                  ) : voice.status === 'transcribing' ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Mic size={17} />
                  )}
                </button>
              )}
            </div>

            {/* Bouton rond d'envoi stylisé (silhouette circulaire icône seule) */}
            <button
              type="submit"
              data-compact-btn="true"
              disabled={!canSend}
              aria-label={isEn ? 'Send message' : 'Envoyer le message'}
              title={isEn ? 'Send' : 'Envoyer'}
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-all duration-150 ${
                canSend
                  ? 'bg-[#1B7A3E] text-white shadow-[0_4px_14px_rgba(27,122,62,0.4)] hover:bg-[#166633] active:scale-95 cursor-pointer'
                  : 'bg-[#1B7A3E]/20 text-[#1B7A3E] dark:text-[#6ee7b7]/70 opacity-80 cursor-not-allowed'
              }`}
            >
              {loading ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <SendHorizontal size={18} strokeWidth={2.2} />
              )}
            </button>
          </form>
        </div>
      </footer>
    </div>
  )
}
