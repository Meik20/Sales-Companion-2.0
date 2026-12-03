'use client'

import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import {
  collection,
  query,
  where,
  onSnapshot,
  limit
} from 'firebase/firestore'
import { firestore } from '@/services/firebase/client'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useTranslation } from '@/providers/I18nProvider'

export type BroadcastCategory =
  | 'information'
  | 'promotion'
  | 'renewal'
  | 'maintenance'
  | 'action_required'

export type UserNotification = {
  id: string
  broadcastId?: string
  userId: string
  type: 'prospect_transfer' | 'prospect_assignment' | 'deadline_reminder' | 'general'
  title: string
  message: string
  link?: string
  read: boolean
  createdAt: string
  metadata?: {
    count?: number
    senderUid?: string
    senderName?: string
    deadline?: string | null
    category?: BroadcastCategory
    priority?: 'normal' | 'important' | 'urgent'
    officialTeam?: boolean
    ctaLabel?: string | null
    showBanner?: boolean
    daysRemaining?: number
    slot?: 'morning' | 'evening'
    automated?: boolean
    [key: string]: unknown
  }
}

/**
 * Hook hybride temps réel & API optimisé pour la consommation de données :
 * - Notifications personnelles : écoutées en temps réel via onSnapshot Firestore (repli API unique si erreur)
 * - Communications admin (`admin_broadcasts`) : chargées via `/api/notifications?scope=broadcasts` (cache serveur 60s)
 * - Zéro double lecture Firestore au démarrage et zéro double écriture au marquage lu.
 */
export function useUserNotifications() {
  const { user } = useCurrentUser()
  const { lang } = useTranslation()
  const userRef = useRef(user)
  userRef.current = user

  const [personalNotifications, setPersonalNotifications] = useState<UserNotification[]>([])
  const [broadcastNotifications, setBroadcastNotifications] = useState<UserNotification[]>([])
  const [loading, setLoading] = useState(true)
  const isMountedRef = useRef(true)
  const hasFallbackFiredRef = useRef(false)

  // Repli complet (personnelles + broadcasts) uniquement si onSnapshot est bloqué
  const fetchAllFromApi = useCallback(async () => {
    const currentUser = userRef.current
    if (!currentUser?.uid) return
    try {
      const token = await currentUser.getIdToken?.()
      if (!token) return

      const res = await fetch(`/api/notifications?lang=${encodeURIComponent(lang)}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      if (!res.ok) return

      const data = await res.json()
      if (isMountedRef.current) {
        if (Array.isArray(data.notifications)) {
          setPersonalNotifications(data.notifications)
        }
        if (Array.isArray(data.broadcasts)) {
          setBroadcastNotifications(data.broadcasts)
        }
        setLoading(false)
      }
    } catch (err) {
      console.warn('[useUserNotifications] fetchAllFromApi error:', err)
    }
  }, [lang])

  // Chargement léger des annonces officielles uniquement (`scope=broadcasts`)
  const fetchBroadcastsOnly = useCallback(async () => {
    const currentUser = userRef.current
    if (!currentUser?.uid) return
    try {
      const token = await currentUser.getIdToken?.()
      if (!token) return

      const res = await fetch(
        `/api/notifications?scope=broadcasts&lang=${encodeURIComponent(lang)}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )
      if (!res.ok) return

      const data = await res.json()
      if (Array.isArray(data.broadcasts) && isMountedRef.current) {
        setBroadcastNotifications(data.broadcasts)
      }
    } catch (err) {
      console.warn('[useUserNotifications] fetchBroadcastsOnly error:', err)
    }
  }, [lang])

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  // Charger les broadcasts actifs dès l'authentification ou changement de langue
  useEffect(() => {
    if (!user?.uid) {
      setPersonalNotifications([])
      setBroadcastNotifications([])
      setLoading(false)
      return
    }
    void fetchBroadcastsOnly()
  }, [user?.uid, fetchBroadcastsOnly])

  // Écoute Firestore temps réel pour les notifications personnelles uniquement (pas de double appel API)
  useEffect(() => {
    const uid = user?.uid
    if (!uid) return

    hasFallbackFiredRef.current = false

    const q = query(
      collection(firestore, 'userNotifications'),
      where('userId', '==', uid),
      limit(60)
    )

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const notifs: UserNotification[] = snap.docs.map((docSnap) => {
          const data = docSnap.data()
          let createdAtStr = new Date().toISOString()
          if (data.createdAt?.toDate) {
            createdAtStr = data.createdAt.toDate().toISOString()
          } else if (typeof data.createdAt === 'string') {
            createdAtStr = data.createdAt
          }

          return {
            id: docSnap.id,
            userId: data.userId,
            type: data.type || 'general',
            title: data.title || 'Notification',
            message: data.message || '',
            link: data.link || '/pipeline',
            read: Boolean(data.read),
            createdAt: createdAtStr,
            metadata: data.metadata || {}
          }
        })

        notifs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

        if (isMountedRef.current) {
          setPersonalNotifications(notifs)
          setLoading(false)
        }
      },
      (error) => {
        if (!hasFallbackFiredRef.current) {
          hasFallbackFiredRef.current = true
          console.warn('[useUserNotifications] onSnapshot fallback vers API:', error.message)
          void fetchAllFromApi()
        }
      }
    )

    return () => unsubscribe()
  }, [user?.uid, fetchAllFromApi])

  const notifications = useMemo(() => {
    const merged = [...broadcastNotifications, ...personalNotifications]
    return merged.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  }, [broadcastNotifications, personalNotifications])

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  )

  const markAsRead = useCallback(
    async (id: string) => {
      const isBroadcast = id.startsWith('broadcast:')
      const broadcastId = isBroadcast ? id.slice('broadcast:'.length) : undefined

      if (isBroadcast) {
        setBroadcastNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, read: true } : n))
        )
      } else {
        setPersonalNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, read: true } : n))
        )
      }

      try {
        const token = await user?.getIdToken?.()
        if (!token) return
        await fetch('/api/notifications', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(broadcastId ? { broadcastId } : { id })
        })
      } catch (err) {
        console.warn('[useUserNotifications] Erreur marquage notification:', err)
      }
    },
    [user]
  )

  const markAllAsRead = useCallback(async () => {
    const unreadPersonal = personalNotifications.filter((n) => !n.read)
    const unreadBroadcasts = broadcastNotifications.filter((n) => !n.read && n.broadcastId)
    if (unreadPersonal.length === 0 && unreadBroadcasts.length === 0) return

    setPersonalNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    setBroadcastNotifications((prev) => prev.map((n) => ({ ...n, read: true })))

    try {
      const token = await user?.getIdToken?.()
      if (!token) return
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          all: true,
          broadcastIds: unreadBroadcasts.map((b) => b.broadcastId!)
        })
      })
    } catch (err) {
      console.warn('[useUserNotifications] Erreur tout marquer comme lu:', err)
    }
  }, [personalNotifications, broadcastNotifications, user])

  return {
    notifications,
    unreadCount,
    loading,
    markAsRead,
    markAllAsRead,
    refresh: fetchBroadcastsOnly
  }
}
