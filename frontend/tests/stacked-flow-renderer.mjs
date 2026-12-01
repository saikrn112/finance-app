import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import ts from 'typescript'

const source = readFileSync(new URL('../src/StackedFlowSeries.ts', import.meta.url), 'utf8')
let code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
code = code.replace(/import[^;]*from ['"]lightweight-charts['"];?/, 'const customSeriesDefaultOptions = {};')
const { StackedFlowSeries } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
const view = new StackedFlowSeries()
// Custom-series originalData excludes time; keep period as explicit metadata.
const item = { period: '2024-01-01', value: 40, segments: [
  { name: 'Dining', value: 40, color: '#111111' },
  { name: 'Insurance', value: 20, color: '#222222' },
  { name: 'Shopping', value: -15, color: '#333333' },
  { name: 'Government', value: -5, color: '#444444' },
] }
assert.deepEqual(view.priceValueBuilder(item), [-20, 60, 40])
assert.deepEqual(view.priceValueBuilder({ ...item, value: 0, segments: [{ name: 'Spend', value: 10 }, { name: 'Credit', value: -10 }] }), [-10, 10, 0])
const rectangles = []
const context = { save() {}, restore() {}, strokeRect() {}, fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle, alpha: this.globalAlpha }) } }
view.update({ bars: [{ x: 50, time: 0, originalData: item }], barSpacing: 20, visibleRange: { from: 0, to: 1 }, conflationFactor: 1 }, { ...view.defaultOptions(), highlightedCategory: 'Insurance' })
view.draw({ useBitmapCoordinateSpace: draw => draw({ context, horizontalPixelRatio: 2, verticalPixelRatio: 2 }) }, value => 100 - value)
assert.deepEqual(rectangles.map(rect => [rect.y, rect.height]), [[120, 80], [80, 40], [200, 30], [230, 10]])
assert.deepEqual(rectangles.map(rect => rect.alpha), [0.2, 1, 0.2, 0.2])
assert.equal(view.categoryAt(50, 70), 'Dining')
assert.equal(view.categoryAt(50, 50), 'Insurance')
assert.equal(view.categoryAt(50, 110), 'Shopping')
assert.equal(view.categoryAt(50, 118), 'Government')
assert.equal(view.categoryAt(50, 130), null)
rectangles.length = 0
view.update({ bars: [{ x: 50, time: 0, originalData: item }], barSpacing: 20, visibleRange: { from: 0, to: 1 }, conflationFactor: 1 }, view.defaultOptions())
view.draw({ useBitmapCoordinateSpace: draw => draw({ context, horizontalPixelRatio: 2, verticalPixelRatio: 2 }) }, value => 100 - value)
assert.deepEqual(rectangles.map(rect => rect.alpha), [1, 1, 1, 1])
rectangles.length = 0
const selectedData = { bars: [{ x: 50, time: 0, originalData: item }, { x: 80, time: 1, originalData: { ...item, period: '2024-02-01' } }], barSpacing: 20, visibleRange: { from: 0, to: 2 }, conflationFactor: 1 }
view.update(selectedData, { ...view.defaultOptions(), selectedPeriod: '2024-01-01' })
view.draw({ useBitmapCoordinateSpace: draw => draw({ context, mediaSize: { width: 100, height: 150 }, horizontalPixelRatio: 2, verticalPixelRatio: 2 }) }, value => 100 - value)
assert.deepEqual(rectangles.slice(1, 5).map(rect => rect.alpha), [1, 1, 1, 1])
assert.deepEqual(rectangles.slice(5).map(rect => rect.alpha), [0.45, 0.45, 0.45, 0.45])
assert.equal(rectangles.filter(rect => rect.alpha === 0.12).length, 1)
assert.equal(rectangles.length, 9)
console.log('Native stacked flow: signed baselines, zero-net refunds, Retina geometry, hover dimming and hit identification passed.')
