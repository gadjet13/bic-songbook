const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const api = {}
vm.runInNewContext(ts.transpile(fs.readFileSync('src/lib/stage-pagination.ts', 'utf8'), {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
}), { exports: api })

const paginate = (...args) => JSON.parse(JSON.stringify(api.paginateStage(...args)))

test('flows top to bottom and keeps grouped headings with the first chart row', () => {
  assert.deepEqual(paginate([20, 20, 35, 15, 15, 15], 50, 2), [[[0, 1], [2, 3]], [[4, 5]]])
})

test('isolates oversized units in a column and preserves every row', () => {
  assert.deepEqual(paginate([20, 125, 30, 20], 50, 2), [[[0], [1]], [[2, 3]]])
  assert.deepEqual(paginate([], 50, 2), [])
})

test('keeps one readable column on narrow displays', () => {
  assert.equal(api.pagedStageColumnCount('auto', 699, 16), 1)
  assert.equal(api.pagedStageColumnCount('auto', 700, 16), 2)
  assert.equal(api.pagedStageColumnCount('two', 495, 16), 1)
  assert.equal(api.pagedStageColumnCount('two', 496, 16), 2)
  assert.equal(api.pagedStageColumnCount('one', 1200, 16), 1)
})
