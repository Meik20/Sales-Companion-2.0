import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useState } from 'react'
import { useMobileStageScroll } from '../useMobileStageScroll'

describe('useMobileStageScroll', () => {
  let container: HTMLDivElement
  let anchor: HTMLDivElement

  beforeEach(() => {
    container = document.createElement('div')
    container.id = 'main-scroll-container'
    Object.defineProperty(container, 'scrollHeight', { value: 2500, configurable: true })
    Object.defineProperty(container, 'clientHeight', { value: 600, configurable: true })
    container.scrollTop = 0
    container.getBoundingClientRect = () =>
      ({ top: 56, left: 0, right: 360, bottom: 656, width: 360, height: 600 } as DOMRect)

    anchor = document.createElement('div')
    // Quand scrollTop === 0, l'ancre est à y = 256 -> seuil sticky = 200 (256 - 56)
    anchor.getBoundingClientRect = () =>
      ({
        top: 256 - container.scrollTop,
        left: 0,
        right: 360,
        bottom: 256 - container.scrollTop,
        width: 360,
        height: 0
      } as DOMRect)

    container.appendChild(anchor)
    document.body.appendChild(container)

    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
      cb(0)
      return 1
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('keeps scrollTop intact when switching stage before the sticky header reaches top', () => {
    container.scrollTop = 40
    const { result } = renderHook(() => {
      const [stage, setStage] = useState('prospection')
      const scroll = useMobileStageScroll(stage, setStage, true)
      scroll.stickyAnchorRef.current = anchor
      return { stage, ...scroll }
    })

    act(() => {
      result.current.switchStage('negociation')
    })

    expect(result.current.stage).toBe('negociation')
    expect(container.scrollTop).toBe(40)
  })

  it('resets unvisited columns to sticky top and restores previously scrolled columns independently', () => {
    container.scrollTop = 950 // Au-delà du seuil sticky (200)
    const { result } = renderHook(() => {
      const [stage, setStage] = useState('prospection')
      const scroll = useMobileStageScroll(stage, setStage, true)
      scroll.stickyAnchorRef.current = anchor
      return { stage, ...scroll }
    })

    // Passage vers Négociation (pas encore scrollée) : cale à la ligne sticky (200)
    act(() => {
      result.current.switchStage('negociation')
    })
    expect(result.current.stage).toBe('negociation')
    expect(container.scrollTop).toBe(200)

    // L'utilisateur scrolle ensuite dans Négociation jusqu'à 480
    container.scrollTop = 480

    // Retour sur Prospection : restaure sa position mémorisée (950)
    act(() => {
      result.current.switchStage('prospection')
    })
    expect(result.current.stage).toBe('prospection')
    expect(container.scrollTop).toBe(950)

    // Re-basculer sur Négociation : restaure sa position mémorisée (480)
    act(() => {
      result.current.switchStage('negociation')
    })
    expect(result.current.stage).toBe('negociation')
    expect(container.scrollTop).toBe(480)
  })
})
