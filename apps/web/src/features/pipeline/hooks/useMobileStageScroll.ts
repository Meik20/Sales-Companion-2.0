'use client'

import { useCallback, useEffect, useRef } from 'react'

/**
 * Préserve indépendamment la position de lecture de chaque colonne du pipeline sur mobile
 * dans `#main-scroll-container` tout en maintenant l'en-tête sticky bloqué en haut
 * lors du passage d'un onglet à un autre (clic ou swipe).
 */
export function useMobileStageScroll(
  activeStage: string,
  setActiveStage: (nextStage: string) => void,
  enabled: boolean
) {
  const stickyAnchorRef = useRef<HTMLDivElement | null>(null)
  const tabListRef = useRef<HTMLDivElement | null>(null)
  const scrollByStageRef = useRef<Record<string, number>>({})
  const pendingRestoreStageRef = useRef<string | null>(null)

  const getStickyThreshold = useCallback((container: HTMLElement): number | null => {
    const anchor = stickyAnchorRef.current
    if (!anchor) return null
    const containerRect = container.getBoundingClientRect()
    const anchorRect = anchor.getBoundingClientRect()
    return Math.max(0, Math.round(container.scrollTop + (anchorRect.top - containerRect.top)))
  }, [])

  const switchStage = useCallback(
    (nextStage: string) => {
      if (nextStage === activeStage) return
      if (enabled && typeof document !== 'undefined') {
        const container = document.getElementById('main-scroll-container')
        if (container) {
          scrollByStageRef.current[activeStage] = container.scrollTop
          pendingRestoreStageRef.current = nextStage
        }
      }
      setActiveStage(nextStage)
    },
    [activeStage, enabled, setActiveStage]
  )

  useEffect(() => {
    if (!enabled) return

    const tabList = tabListRef.current
    if (tabList) {
      const selectedBtn = tabList.querySelector<HTMLElement>('[aria-selected="true"]')
      if (selectedBtn && typeof selectedBtn.scrollIntoView === 'function') {
        selectedBtn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
      }
    }

    const targetStage = pendingRestoreStageRef.current
    if (!targetStage || targetStage !== activeStage) return
    pendingRestoreStageRef.current = null

    const container = document.getElementById('main-scroll-container')
    if (!container) return

    const rafId = window.requestAnimationFrame(() => {
      const threshold = getStickyThreshold(container)
      if (threshold === null) return

      const prevTop = container.scrollTop
      const wasStuck = prevTop >= threshold
      if (!wasStuck) return

      const savedTop = scrollByStageRef.current[targetStage]
      const targetTop =
        typeof savedTop === 'number' && savedTop >= threshold ? savedTop : threshold
      const maxTop = Math.max(0, container.scrollHeight - container.clientHeight)
      container.scrollTop = Math.min(targetTop, maxTop)
    })

    return () => window.cancelAnimationFrame(rafId)
  }, [activeStage, enabled, getStickyThreshold])

  return {
    stickyAnchorRef,
    tabListRef,
    switchStage
  }
}
