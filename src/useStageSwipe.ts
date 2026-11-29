import { useRef, type TouchEvent } from 'react'

export type StageTurn = (direction: -1 | 1) => void

export function useStageSwipe(turn?: StageTurn) {
  const touchStart = useRef<{id: number; x: number; y: number} | null>(null)
  return {
    'data-swipe': !!turn || undefined,
    onTouchStart: turn && ((event: TouchEvent<HTMLDivElement>) => {
      const target = event.target instanceof Element ? event.target.closest('[data-stage-overflow]') : null
      const touch = event.touches[0]
      touchStart.current = event.touches.length === 1 && !target
        ? {id: touch.identifier, x: touch.clientX, y: touch.clientY} : null
    }),
    onTouchCancel: () => { touchStart.current = null },
    onTouchEnd: turn && ((event: TouchEvent<HTMLDivElement>) => {
      const start = touchStart.current
      touchStart.current = null
      if (!start || event.touches.length) return
      const touch = Array.from(event.changedTouches).find(point => point.identifier === start.id)
      if (!touch) return
      const x = touch.clientX - start.x
      const y = touch.clientY - start.y
      if (Math.abs(x) >= 50 && Math.abs(x) > Math.abs(y) * 1.5) turn(x < 0 ? 1 : -1)
    }),
  }
}
