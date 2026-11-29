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

export default function PagedStageChart({units, signature, fontSize, columns, ref, canSwipe}: {
  units: ReactNode[]; signature: string; fontSize: number; columns: ReaderColumns
  ref: Ref<{turn: StageTurn}>; canSwipe: () => boolean
}) {
  const frame = useRef<HTMLDivElement>(null)
  const measure = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<{layout: Layout; page: number; anchor: number} | null>(null)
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
        const anchor = current?.anchor ?? 0
        const matched = layout.pages.findIndex(page => page.some(column => column.includes(anchor)))
        const page = matched >= 0 ? matched : Math.max(0, Math.min(current?.page ?? 0, layout.pages.length - 1))
        return {layout, page, anchor: matched >= 0 ? anchor : layout.pages[page]?.[0]?.[0] ?? 0}
      })
    }

    rebuild()
    const observer = new ResizeObserver(rebuild)
    observer.observe(viewport)
    document.fonts.ready.then(rebuild)
    return () => { active = false; observer.disconnect() }
  }, [signature, fontSize, columns, gap])

  function turn(direction: -1 | 1) {
    setView(current => {
      if (!current) return current
      const page = current.page + direction
      const anchor = current.layout.pages[page]?.[0]?.[0]
      return anchor === undefined ? current : {...current, page, anchor}
    })
  }

  useImperativeHandle(ref, () => ({turn}))
  const swipe = useStageSwipe(direction => { if (canSwipe()) turn(direction) })
  const page = view?.page ?? 0
  const pageCount = view?.layout.pages.length ?? 1

  return <div className="stage-paged-reader">
    <div ref={frame} className="stage-chart-frame stage-paged-frame" {...swipe}>
      <div ref={measure} className="stage-chart stage-measure stage-page-measure" style={{fontSize}} aria-hidden="true">
        {units.map((unit, index) => <div className="stage-unit" key={index}>{unit}</div>)}
      </div>
      {view && <div className="stage-chart stage-columns stage-page-columns" style={{
        fontSize, '--stage-column-gap': `${gap}px`, gridTemplateColumns: `repeat(${view.layout.count}, ${view.layout.width}px)`,
      } as CSSProperties}>
        {view.layout.pages[page]?.map((column, index) => <div className="stage-column" key={index}>
          {column.map(row => {
            const overflow = view.layout.overflow.has(row)
            return <div className="stage-unit" key={row} data-stage-overflow={overflow || undefined}
              tabIndex={overflow ? 0 : undefined} role={overflow ? 'region' : undefined} aria-label={overflow ? 'Scrollable chart row' : undefined}
              style={overflow ? {maxHeight: view.layout.height} : undefined}>{units[row]}</div>
          })}
        </div>)}
      </div>}
    </div>
    <nav className="stage-page-navigation" aria-label="Chart pages">
      <button type="button" disabled={page === 0} onClick={() => turn(-1)}
        aria-keyshortcuts="ArrowLeft PageUp">Previous page</button>
      <span aria-live="polite">Page {page + 1} of {pageCount}</span>
      <button type="button" disabled={page + 1 >= pageCount} onClick={() => turn(1)}
        aria-keyshortcuts="ArrowRight PageDown">Next page</button>
    </nav>
  </div>
}
