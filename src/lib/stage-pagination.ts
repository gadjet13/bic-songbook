import type { ReaderColumns } from './reader-lines'

export function pagedStageColumnCount(preference: ReaderColumns, width: number, gap: number) {
  if (preference === 'one' || (width - gap) / 2 < 240) return 1
  return preference === 'two' || width >= 700 ? 2 : 1
}

// Keep measured units together. A unit taller than the viewport gets its own
// column and can scroll locally without borrowing space from the next unit.
export function paginateStage(heights: readonly number[], height: number, count: number) {
  const pages: number[][][] = []
  let page: number[][] = []
  let column: number[] = []
  let used = 0
  heights.forEach((rowHeight, index) => {
    if (column.length && used + rowHeight > height) {
      page.push(column)
      column = []
      used = 0
      if (page.length === count) {
        pages.push(page)
        page = []
      }
    }
    column.push(index)
    used += Math.min(height, rowHeight)
  })
  if (column.length) page.push(column)
  if (page.length) pages.push(page)
  return pages
}
