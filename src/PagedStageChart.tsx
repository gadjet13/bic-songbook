import { useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import type { ReaderColumns } from './lib/reader-lines'
import { paginateStage, pagedStageColumnCount } from './lib/stage-pagination'
import { useStageSwipe, type StageTurn } from './useStageSwipe'

type Layout = {
  pages: number[][][]
  height: number
  count: number
  width: number
  overflow: Set<number>
}

export default function PagedStageChart({songId, units, signature, fontSize, columns, ref, canSwipe, enterAtEnd, previousSong, nextSong, turnSong}: {
  songId: string; units: ReactNode[]; signature: string; fontSize: number; columns: ReaderColumns
  ref: Ref<{turn: StageTurn}>; canSwipe: () => boolean
  enterAtEnd: boolean; previousSong: boolean; nextSong: boolean; turnSong: StageTurn
}) {
  const frame = useRef<HTMLDivElement>(null)
  const measure = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<{songId: string; layout: Layout; page: number; anchor: number} | null>(null)
  const gap = Math.max(12, Math.ceil(fontSize * .75))

  useLayoutEffect(() => {
    const viewport = frame.current!
    const measuring = measure.current!
    let active = true
    function rebuild() {
      if (!active || !viewport.clientWidth || !viewport.clientHeight) return
      const height = viewport.clientHeight
      const count = pagedStageColumnCount(columns, viewport.clientWidth, gap)
      const width = (viewport.clientWidth - gap * (count - 1)) / count
      measuring.style.width = width + 'px'
      const overflow = new Set<number>()
      const heights = Array.from(measuring.children, (unit, index) => {
        const measured = Math.ceil(unit.getBoundingClientRect().height)
        if (measured > height || unit.scrollWidth > unit.clientWidth) overflow.add(index)
        return measured
      })
      const layout = {pages: paginateStage(heights, height, count), overflow, width, height, count}
      setView(current => {
        if (current?.songId !== songId) {
          const page = enterAtEnd ? Math.max(0, layout.pages.length - 1) : 0
          return {songId, layout, page, anchor: layout.pages[page]?.[0]?.[0] ?? 0}
        }
        const anchor = current.anchor
        const matched = layout.pages.findIndex(page => page.some(column => column.includes(anchor)))
        const page = matched >= 0 ? matched : Math.max(0, Math.min(current.page, layout.pages.length - 1))
        return {songId, layout, page, anchor: matched >= 0 ? anchor : layout.pages[page]?.[0]?.[0] ?? 0}
      })
    }

    rebuild()
    const observer = new ResizeObserver(rebuild)
    observer.observe(viewport)
    document.fonts.ready.then(rebuild)
    return () => { active = false; observer.disconnect() }
  }, [songId, signature, fontSize, columns, gap, enterAtEnd])

  const current = view?.songId === songId ? view : null
  const page = current?.page ?? 0
  const pageCount = current?.layout.pages.length ?? 1

  function turn(direction: -1 | 1) {
    if (!current) return
    const nextPage = page + direction
    const anchor = current.layout.pages[nextPage]?.[0]?.[0]
    if (anchor !== undefined) setView({...current, page: nextPage, anchor})
    else if (direction < 0 ? previousSong : nextSong) turnSong(direction)
  }

  useImperativeHandle(ref, () => ({turn}))
  const swipe = useStageSwipe(direction => { if (canSwipe()) turn(direction) })

  return <div className="stage-paged-reader">
    <div ref={frame} className="stage-chart-frame stage-paged-frame" {...swipe}>
      <div ref={measure} className="stage-chart stage-measure stage-page-measure" style={{fontSize}} aria-hidden="true">
        {units.map((unit, index) => <div className="stage-unit" key={index}>{unit}</div>)}
      </div>
      {current && <div className="stage-chart stage-columns stage-page-columns" style={{
        fontSize, '--stage-column-gap': `${gap}px`, gridTemplateColumns: `repeat(${current.layout.count}, ${current.layout.width}px)`,
      } as CSSProperties}>
        {current.layout.pages[page]?.map((column, index) => <div className="stage-column" key={index}>
          {column.map(row => {
            const overflow = current.layout.overflow.has(row)
            return <div className="stage-unit" key={row} data-stage-overflow={overflow || undefined}
              tabIndex={overflow ? 0 : undefined} role={overflow ? 'region' : undefined} aria-label={overflow ? 'Scrollable chart row' : undefined}
              style={overflow ? {maxHeight: current.layout.height} : undefined}>{units[row]}</div>
          })}
        </div>)}
      </div>}
    </div>
    <nav className="stage-page-navigation" aria-label="Chart pages">
      <button type="button" disabled={!current || (page === 0 && !previousSong)} onClick={() => turn(-1)}
        aria-keyshortcuts="j ArrowLeft PageUp">Previous page (j)</button>
      <span aria-live="polite">Page {page + 1} of {pageCount}</span>
      <button type="button" disabled={!current || (page + 1 >= pageCount && !nextSong)} onClick={() => turn(1)}
        aria-keyshortcuts="k ArrowRight PageDown">Next page (k)</button>
    </nav>
  </div>
}
