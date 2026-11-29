import { Children, Fragment, cloneElement, isValidElement, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { displaySong } from './SongChart'
import { CueText } from './SetlistCues'
import { songCueLocation } from './lib/cue-locations'
import type { SetlistCue } from './lib/setlist-cues'
import { balanceStageColumns, fitStageColumns, type StageColumn, type StageRow } from './lib/stage-layout'
import { stageView } from './lib/stage-url'
import { allowNavigation } from './lib/unsaved'
import ReadingTextSize from './ReadingTextSize'
import ReadingColumns from './ReadingColumns'
import PagedStageChart from './PagedStageChart'
import type { ReaderColumns } from './lib/reader-lines'
import { useStageSwipe, type StageTurn } from './useStageSwipe'
import './StageReader.css'

export type StageChart = {
  id: string
  title: string
  content: string
  key: string
  soundingKey: string
  transpose?: number
  capo?: number
  cues?: SetlistCue[]
}

export function useStageView(enabled: boolean) {
  const [view, setView] = useState(() => stageView())
  useEffect(() => {
    const sync = () => setView(stageView())
    sync()
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [enabled])

  function open(song?: string) {
    if (!enabled || !allowNavigation()) return
    const url = new URL(location.href)
    url.searchParams.set('view', 'stage')
    if (song) url.searchParams.set('song', song)
    if (stageView()) history.replaceState(history.state, '', url)
    else history.pushState({ ...history.state, bicStageEntry: true }, '', url)
    setView(stageView())
  }

  function close() {
    if (history.state?.bicStageEntry) {
      history.back()
      return
    }
    const url = new URL(location.href)
    url.searchParams.delete('view')
    url.searchParams.delete('song')
    history.replaceState(history.state, '', url)
    setView(null)
  }
  return { view: enabled ? view : null, open, close }
}

const columnOptions = ['auto', 'one', 'two', 'three', 'four', 'five', 'six'] as const
type StageColumns = typeof columnOptions[number]
type Orientation = 'portrait' | 'landscape'
const previousKeys = ['j', 'ArrowLeft', 'PageUp']
const nextKeys = ['k', 'ArrowRight', 'PageDown']
type StageLayout = { size: number; scale: number; gap: number; columns: StageColumn[] }

function wrapStageBars(line: ReactNode) {
  if (!isValidElement<{className: string; children: ReactNode}>(line) ||
      !line.props.className.includes('song-bar-row')) return line
  const measures: ReactNode[][] = [[]]
  let firstBar = true
  for (const part of Children.toArray(line.props.children)) {
    const measure = measures[measures.length - 1]
    measure.push(part)
    if (typeof part === 'string' && /^\|+$/.test(part)) {
      if (!firstBar) measures.push([])
      firstBar = false
    }
  }
  // Keep the closing parenthesis, if any, attached to the last measure.
  if (measures.length > 1) {
    const tail = measures.pop()!
    measures[measures.length - 1].push(...tail)
  }
  return cloneElement(line, {}, measures.map((measure, index) =>
    <Fragment key={index}>{index > 0 && <wbr/>}<span className="stage-bar-measure">{measure}</span></Fragment>))
}

function stageChartUnits(chart: StageChart, includePrivate = true, paged = false) {
  const { title, content, key, soundingKey, transpose = 0, capo } = chart
  const cues = (chart.cues ?? []).filter(cue => includePrivate || cue.scope === 'team')
  const units: ReactNode[] = [
    <div className="stage-chart-heading">
      <h2>{title}</h2>
      {soundingKey && <p>Key: {soundingKey}{!!capo && <> · Capo {capo} · Shapes: {key}</>}</p>}
      <CueText cues={cues} location={songCueLocation}/>
    </div>,
  ]
  const sectionBlocks = displaySong(content, transpose, key, true, true, (location, heading) => <>
    <div className="song-section">{heading}</div>
    <CueText cues={cues} location={location}/>
  </>, false, true)
  for (const block of sectionBlocks) {
    const [heading, lines] = block.props.children
    const rows = Children.toArray(lines).map(line => paged ? wrapStageBars(line) : line)
    if (heading) units.push(<>{heading}{rows.shift()}</>)
    units.push(...rows)
  }

  return {units, signature: JSON.stringify([title, content, key, soundingKey, transpose, capo, cues])}
}

function FittedChart({chart, columns, paper = false, includePrivate = true, onSize, onSwipe}: {
  chart: StageChart; columns: StageColumns; paper?: boolean; includePrivate?: boolean
  onSize?: (size: number) => void; onSwipe?: (direction: -1 | 1) => void
}) {
  const frame = useRef<HTMLDivElement>(null)
  const measure = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<StageLayout | null>(null)
  const { units, signature } = stageChartUnits(chart, includePrivate)
  const swipe = useStageSwipe(onSwipe)

  useLayoutEffect(() => {
    const viewport = frame.current!
    const measuring = measure.current!
    let active = true
    const count = columns === 'auto' ? 'auto' : columnOptions.indexOf(columns)
    function fit() {
      if (!active || !viewport.clientWidth || !viewport.clientHeight) return
      const lineCounts = Array.from(measuring.children, unit =>
        unit.querySelectorAll('.stage-chart-heading, .song-section, .song-line, .setlist-cue').length || 1)
      function at(size: number, scale = 1, columnCount: number | 'auto' = count): (StageLayout & {rows: StageRow[]}) | null {
        measuring.style.fontSize = size + 'px'
        const rows = Array.from(measuring.children, (row, index) => {
          const box = row.getBoundingClientRect()
          return { width: Math.ceil(box.width), height: Math.ceil(box.height), lines: lineCounts[index] }
        })
        const gap = Math.max(8, Math.ceil(size * .75))
        const width = viewport.clientWidth / scale
        const height = viewport.clientHeight / scale
        const columns = fitStageColumns(rows, width, height, gap, columnCount)
        return columns ? { size, scale, gap, columns, rows } : null
      }

      let fitted = at(paper ? 18 : 32)
      if (!fitted) {
        let low = 1
        let high = paper ? 17 : 31
        while (low <= high) {
          const candidate = Math.floor((low + high) / 2)
          const result = at(candidate)
          if (result) {
            fitted = result
            low = candidate + 1
          } else high = candidate - 1
        }
      }
      // Scale exceptionally large charts uniformly without wrapping any rows.
      for (let scale = .5; !fitted; scale /= 2) fitted = at(1, scale)
      const totals = [0]
      for (const lines of lineCounts) totals.push(totals[totals.length - 1] + lines)
      const spread = (columns: StageColumn[]) => {
        const counts = columns.map(({start, end}) => totals[end] - totals[start])
        return Math.max(...counts) - Math.min(...counts)
      }
      function balance({rows, size, scale, gap, columns}: StageLayout & {rows: StageRow[]}): StageLayout {
        return {
          size, scale, gap, columns: balanceStageColumns(rows, viewport.clientWidth / scale, viewport.clientHeight / scale, gap, columns),
        }
      }

      let best = balance(fitted)
      // A small reduction in text size can give wide rows enough room to share a column.
      const smallest = Math.max(12, fitted.size - 3, Math.floor(fitted.size * .85))
      for (let size = fitted.size - 1; size >= smallest && spread(best.columns) > 2; size--) {
        const candidate = at(size, fitted.scale, fitted.columns.length)
        if (!candidate) continue
        const balanced = balance(candidate)
        if (spread(balanced.columns) < spread(best.columns)) best = balanced
      }
      setLayout(best)
      onSize?.(best.size * best.scale)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(viewport)
    document.fonts.ready.then(fit)
    return () => { active = false; observer.disconnect() }
  }, [signature, columns, paper, onSize])

  return <div className="stage-chart-frame" ref={frame} {...swipe}>
    <div className="stage-chart stage-measure" ref={measure} aria-hidden="true">
      {units.map((unit, i) => <div className="stage-unit" key={i}>{unit}</div>)}
    </div>
    {layout && <div className="stage-chart stage-columns" style={{
      fontSize: layout.size, '--stage-column-gap': `${layout.gap}px`, transform: `scale(${layout.scale})`,
      gridTemplateColumns: layout.columns.map(column => `${column.width}px`).join(' '),
    } as CSSProperties}>
      {layout.columns.map(({start, end}) => <div className="stage-column" key={start}>
        {units.slice(start, end).map((unit, i) => <div className="stage-unit" key={start + i}>{unit}</div>)}
      </div>)}
    </div>}
  </div>
}

function storedStagePreference(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}

export default function StageReader({charts, index, select, exit, setlist = false}: {
  charts: StageChart[]; index: number; select?: (index: number) => void; exit: () => void; setlist?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const options = useRef<HTMLDetailsElement>(null)
  const pageReader = useRef<{turn: StageTurn}>(null)
  const [lastPageSong, setLastPageSong] = useState<string | null>(null)
  const [paged, setPaged] = useState(() => storedStagePreference('bic-stage-layout') === 'paged')
  const [fontSize, setFontSize] = useState(() => {
    const saved = Number(storedStagePreference('bic-stage-page-font'))
    return Number.isInteger(saved) && saved >= 12 && saved <= 32 ? saved : 18
  })
  const [pageColumns, setPageColumns] = useState<ReaderColumns>(() => {
    const saved = storedStagePreference('bic-stage-page-columns')
    return saved === 'one' || saved === 'two' ? saved : 'auto'
  })
  const [columns, setColumns] = useState<StageColumns>(() => {
    try {
      const saved = localStorage.getItem('bic-stage-columns')
      const choice = columnOptions.find(option => option === saved)
      if (choice) return choice
    } catch { /* Storage is optional. */ }
    return 'auto'
  })
  const [fittedSize, setFittedSize] = useState(32)
  const [includePrivate, setIncludePrivate] = useState(true)
  const [orientation, setOrientation] = useState<Orientation>('portrait')
  const [print, setPrint] = useState<{charts: StageChart[]; columns: StageColumns; includePrivate: boolean; orientation: Orientation} | null>(null)
  const current = charts[index]
  const pagedChart = paged && current ? stageChartUnits(current, true, true) : null

  function changeLayout(usePages: boolean) {
    setLastPageSong(null)
    setPaged(usePages)
  }

  function changeSong(direction: -1 | 1, turnFromBoundary = false) {
    const target = charts[index + direction]
    if (!setlist || !select || !target) return
    setLastPageSong(turnFromBoundary && direction < 0 ? target.id : null)
    select(index + direction)
  }

  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  useEffect(() => {
    try { localStorage.setItem('bic-stage-columns', columns) } catch { /* Storage is optional. */ }
  }, [columns])
  useEffect(() => {
    try {
      localStorage.setItem('bic-stage-layout', paged ? 'paged' : 'fit')
      localStorage.setItem('bic-stage-page-font', String(fontSize))
      localStorage.setItem('bic-stage-page-columns', pageColumns)
    } catch { /* Storage is optional. */ }
  }, [paged, fontSize, pageColumns])

  useEffect(() => {
    function keys(event: KeyboardEvent) {
      if (event.key === 'Escape' && dialog.current?.open) {
        event.preventDefault()
        event.stopImmediatePropagation()
        if (options.current?.open) {
          options.current.open = false
          options.current.querySelector('summary')?.focus()
        } else if (!event.repeat && !print) exit()
        return
      }
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
          event.shiftKey || print || options.current?.open ||
          (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]'))) return
      const direction = previousKeys.includes(event.key) ? -1 : nextKeys.includes(event.key) ? 1 : 0
      if (paged && direction && pageReader.current) {
        const scrolling = event.target instanceof Element && event.target.closest('[data-stage-overflow]')
        if (scrolling && event.key !== 'j' && event.key !== 'k') return
        event.preventDefault()
        pageReader.current.turn(direction)
      } else if (setlist && select && direction) {
        event.preventDefault()
        if (charts[index + direction]) select(index + direction)
      }
    }
    window.addEventListener('keydown', keys, true)
    return () => window.removeEventListener('keydown', keys, true)
  }, [charts, index, select, exit, print, setlist, paged])

  useEffect(() => {
    if (!print) return
    let active = true
    let frame = 0
    const done = () => setPrint(null)
    window.addEventListener('afterprint', done, {once: true})
    document.fonts.ready.then(() => {
      if (!active) return
      frame = requestAnimationFrame(() => {
        try { window.print() } catch { done() }
      })
    })
    return () => {
      active = false
      cancelAnimationFrame(frame)
      window.removeEventListener('afterprint', done)
    }
  }, [print])

  function printCharts(rows: StageChart[]) {
    setPrint({charts: rows, columns, includePrivate, orientation})
  }

  return createPortal(<>
    <dialog className="stage-reader" ref={dialog} aria-label="Stage reader"
      onCancel={event => { event.preventDefault(); if (!print) exit() }}>
      <div className="stage-reader-layout">
        <div className="stage-toolbar">
          {setlist && <nav aria-label="Stage song navigation">
            <button disabled={index <= 0} aria-keyshortcuts={paged ? undefined : previousKeys.join(' ')} onClick={() => changeSong(-1)}>{paged ? 'Previous song' : 'Previous (j)'}</button>
            <span aria-live="polite">{current ? `Song ${index + 1} of ${charts.length}` : 'No songs'}</span>
            <button disabled={index + 1 >= charts.length} aria-keyshortcuts={paged ? undefined : nextKeys.join(' ')} onClick={() => changeSong(1)}>{paged ? 'Next song' : 'Next (k)'}</button>
          </nav>}
          <label className="reading-columns">Layout
            <select aria-label="Layout" value={paged ? 'paged' : 'fit'} onChange={event => changeLayout(event.target.value === 'paged')}>
              <option value="fit">Fit to one page</option>
              <option value="paged">Use multiple pages</option>
            </select>
          </label>
          {paged ? <>
            <ReadingColumns value={pageColumns} onChange={setPageColumns}/>
            <ReadingTextSize value={fontSize} onChange={setFontSize} minimum={12}/>
          </> : <label className="reading-columns">Columns
            <select value={columns} onChange={event => setColumns(event.target.value as StageColumns)}>
              {columnOptions.map((option, count) => <option key={option} value={option}>{count || 'Auto'}</option>)}
            </select>
          </label>}
          <details ref={options} className="stage-print">
            <summary>Print</summary>
            <div>
              <label>Page orientation
                <select value={orientation} onChange={event => setOrientation(event.target.value as Orientation)}>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </label>
              {setlist && <label><input type="checkbox" checked={includePrivate} onChange={event => setIncludePrivate(event.target.checked)}/> Include my private cues</label>}
              <button disabled={!current || !!print} onClick={() => current && printCharts([current])}>Print this song</button>
              {setlist && <button disabled={!charts.length || !!print} onClick={() => printCharts(charts)}>Print full set</button>}
            </div>
          </details>
          <button onClick={exit}>Exit stage view</button>
        </div>
        {current ? (pagedChart ? <PagedStageChart songId={current.id} ref={pageReader} {...pagedChart}
          fontSize={fontSize} columns={pageColumns} canSwipe={() => !print && !options.current?.open}
          enterAtEnd={lastPageSong === current.id}
          previousSong={!!(setlist && select && charts[index - 1])}
          nextSong={!!(setlist && select && charts[index + 1])}
          turnSong={direction => changeSong(direction, true)}/>
          : <FittedChart chart={current} columns={columns} onSize={setFittedSize}
          onSwipe={setlist && select && !print ? direction => {
            if (!options.current?.open && charts[index + direction]) select(index + direction)
          } : undefined}/>)
          : <p>No songs available.</p>}
        {current && !paged && fittedSize < 12 && <p className="stage-fit-note" role="status">Small text in this chart. <button onClick={() => changeLayout(true)}>Use multiple pages</button></p>}
      </div>
    </dialog>
    {print && <div className="stage-print-output" data-orientation={print.orientation} aria-hidden="true">
      {print.charts.map(chart => <section key={chart.id} className="stage-print-page">
        <FittedChart chart={chart} columns={print.columns} paper includePrivate={print.includePrivate}/>
      </section>)}
    </div>}
  </>, document.body)
}
