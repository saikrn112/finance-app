import { customSeriesDefaultOptions } from 'lightweight-charts'
import type { Time, CustomData, CustomSeriesWhitespaceData, CustomSeriesOptions, ICustomSeriesPaneView, ICustomSeriesPaneRenderer, PaneRendererCustomData, PriceToCoordinateConverter } from 'lightweight-charts'
import type { CanvasRenderingTarget2D } from 'fancy-canvas'

interface FlowStackOptions extends CustomSeriesOptions { highlightedCategory: string; selectedPeriod: string; selectionColor: string }

export interface FlowSegment { name: string; value: number; color: string }
export interface StackedFlowData extends CustomData<Time> { period: string; value: number; segments: FlowSegment[] }

/** One native chart series, with category segments sharing a single zero baseline. */
export class StackedFlowSeries implements ICustomSeriesPaneView<Time, StackedFlowData, FlowStackOptions> {
  private data: PaneRendererCustomData<Time, StackedFlowData> | null = null
  private selectedPeriod: string | null = null
  private selectionColor = '#e2e8f0'
  private highlighted: string | null = null
  private hits: { time: Time; name: string; left: number; right: number; top: number; bottom: number }[] = []
  renderer(): ICustomSeriesPaneRenderer { return this }
  update(data: PaneRendererCustomData<Time, StackedFlowData>, options: FlowStackOptions) { this.data = data; this.highlighted = options.highlightedCategory; this.selectedPeriod = options.selectedPeriod; this.selectionColor = options.selectionColor }
  defaultOptions(): FlowStackOptions { return { ...customSeriesDefaultOptions, highlightedCategory: '', selectedPeriod: '', selectionColor: '#e2e8f0', lastValueVisible: false, priceLineVisible: false } }
  isWhitespace(data: StackedFlowData | CustomSeriesWhitespaceData<Time>): data is CustomSeriesWhitespaceData<Time> { return !('segments' in data) }
  priceValueBuilder(data: StackedFlowData) { return [data.segments.reduce((sum, item) => sum + Math.min(item.value, 0), 0), data.segments.reduce((sum, item) => sum + Math.max(item.value, 0), 0), data.value] }
  categoryAt(x: number, y: number) { return this.hits.find(hit => x >= hit.left && x <= hit.right && y >= hit.top && y <= hit.bottom)?.name ?? null }
  draw(target: CanvasRenderingTarget2D, convert: PriceToCoordinateConverter) {
    const data = this.data
    this.hits = []
    if (!data?.visibleRange) return
    target.useBitmapCoordinateSpace(({ context, mediaSize, horizontalPixelRatio: rx, verticalPixelRatio: ry }) => {
      context.save()
      const width = Math.max(1, Math.floor(data.barSpacing * 0.8 * rx))
      for (let index = data.visibleRange!.from; index < data.visibleRange!.to; index++) {
        const bar = data.bars[index]
        if (!bar) continue
        const left = Math.round(bar.x * rx - width / 2)
        if (this.selectedPeriod === bar.originalData.period) {
          context.globalAlpha = 0.12
          context.fillStyle = this.selectionColor
          context.fillRect(left - 2 * rx, 0, width + 4 * rx, mediaSize.height * ry)
          context.globalAlpha = 0.8
          context.strokeStyle = this.selectionColor
          context.lineWidth = rx
          context.strokeRect(left - 2 * rx, rx / 2, width + 4 * rx, mediaSize.height * ry - rx)
        }
        let positive = 0, negative = 0
        for (const item of bar.originalData.segments) {
          const accumulated = item.value >= 0 ? positive : negative
          const y0 = convert(accumulated)
          const next = accumulated + item.value
          const y1 = convert(next)
          if (item.value >= 0) positive = next
          else negative = next
          if (y0 === null || y1 === null || item.value === 0) continue
          const top = Math.round(Math.min(y0, y1) * ry)
          const bottom = Math.round(Math.max(y0, y1) * ry)
          context.globalAlpha = this.highlighted && this.highlighted !== item.name ? 0.2 : this.selectedPeriod && this.selectedPeriod !== bar.originalData.period ? 0.45 : 1
          context.fillStyle = item.color
          context.fillRect(left, top, width, Math.max(1, bottom - top))
          this.hits.push({ time: bar.originalData.period, name: item.name, left: left / rx, right: (left + width) / rx, top: top / ry, bottom: bottom / ry })
        }
      }
      context.restore()
    })
  }
}
