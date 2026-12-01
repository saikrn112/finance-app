import { useEffect, useRef, useMemo, useState } from 'react'
import { createChart, createSeriesMarkers, HistogramSeries, LineSeries, ColorType } from 'lightweight-charts'
import type { Time, IChartApi } from 'lightweight-charts'
import { useFilterStore } from './store'
import { formatCurrency } from './privacy'
import { getCurrencySymbol } from './currency'
import { getCssVar } from './themeUtils'
import { StackedFlowSeries, type StackedFlowData } from './StackedFlowSeries'
import type { ExpenseBucket } from './api'
import { seriesColor } from './spendingSeries'

interface RawTrend { period: string; total: number; [key: string]: any }

interface Props {
  data: RawTrend[]
  navigatorBuckets: ExpenseBucket[]
  buckets: ExpenseBucket[]
  selectedPeriod: string | null
  highlightedCategory: string | null
  visibleCategories: string[]
  onHover: (bucket: ExpenseBucket | null, category: string | null, side: 'outflow' | 'inflow') => void
  onBucketClick: (bucket: ExpenseBucket, category: string | null) => void
  dark: boolean
  filterButton?: React.ReactNode
}

function transformData(data: RawTrend[], excluded: Set<string>) {
  const spending: { time: Time; value: number; color: string }[] = []
  for (const t of data) {
    let spend = 0
    for (const [k, v] of Object.entries(t)) {
      if (k === 'period' || k === 'total' || excluded.has(k) || k === 'Income') continue
      spend += v as number
    }
    spending.push({ time: t.period as Time, value: spend, color: getCssVar('--chart-spending') })
  }
  return { spending }
}

const CHART_HEIGHT_KEY = 'finance-flow-chart-height'

/**
 * The flow chart's default height.
 *
 * Was a flat 500px, which on a laptop window pushed everything below it off-screen and
 * spent most of that space on empty plot area. Proportional to the viewport with a clamp
 * instead: tall enough to read, never more than about a third of the window.
 */
function defaultChartHeight() {
  const viewport = typeof window === 'undefined' ? 900 : window.innerHeight
  // 0.28 capped at 340, not 0.34 capped at 420: on a tall window the old cap was reached
  // every time and the chart alone took a third of the screen, pushing the category and
  // merchant panels below the fold. The drag handle is still there for anyone who wants more.
  return Math.round(Math.min(340, Math.max(220, viewport * 0.28)))
}

/** The height the user last dragged to, if any. */
function storedChartHeight() {
  try {
    const raw = window.localStorage.getItem(CHART_HEIGHT_KEY)
    const value = raw ? Number(raw) : NaN
    // Bounded by the same limits the drag handle enforces, so a hand-edited or stale
    // value cannot produce a chart that is unusable or invisible.
    if (Number.isFinite(value) && value >= 150 && value <= 600) return value
  } catch {
    // Storage can be unavailable; the default is fine.
  }
  return defaultChartHeight()
}

export function CategorizedFlowChart({ data, buckets, navigatorBuckets, visibleCategories, highlightedCategory, selectedPeriod, onHover, onBucketClick, dark, filterButton }: Props) {
  const configRef = useRef({ buckets, navigatorBuckets, onHover, onBucketClick })
  configRef.current = { buckets, navigatorBuckets, onHover, onBucketClick }
  const stacks = useMemo(() => ({ spending: buckets.map(bucket => {
    const segments = visibleCategories.map(name => ({ name, value: bucket.categories[name] ?? 0, color: seriesColor(name) })).filter(item => item.value !== 0)
    return { time: bucket.period as Time, period: bucket.period, value: segments.reduce((sum, item) => sum + item.value, 0), segments } satisfies StackedFlowData
  }) }), [buckets, visibleCategories])
  const observedThrough = new Date().toISOString().slice(0, 10)
  const corePoints = useMemo(() => buckets.map(bucket => bucket.start_date > observedThrough && bucket.count === 0
    ? { time: bucket.period as Time }
    : { time: bucket.period as Time, value: bucket.core_expense }), [buckets, observedThrough])
  const coreSeriesRef = useRef<any>(null)
  const { startDate, endDate } = useFilterStore()
  const privacyMode = useFilterStore((state) => state.privacyMode)
  const displayCurrency = useFilterStore((state) => state.displayCurrency)
  const fmt = (n: number) => formatCurrency(n, privacyMode, { currency: displayCurrency })
  const chartRef = useRef<HTMLDivElement>(null)
  const minimapRef = useRef<HTMLDivElement>(null)
  const minimapWrapRef = useRef<HTMLDivElement>(null)
  const chartApiRef = useRef<IChartApi | null>(null)
  const spendSeriesRef = useRef<any>(null)
  const miniSpendRef = useRef<any>(null)
  const skipSync = useRef(false)
  const hoverSnapshotRef = useRef<string | null>(null)
  const pointerInsideRef = useRef(false)
  const [hoverData, setHoverData] = useState<{ period: string; income: number; spending: number; net: number } | null>(null)
  const [chartHeight, setChartHeight] = useState(storedChartHeight)
  // Mirrors chartHeight so the pointerup handler can read the value the drag ended on.
  // The handler's closure captured the height at pointerdown, so reading `chartHeight`
  // there would persist the height the drag *started* from.
  const chartHeightRef = useRef(chartHeight)
  useEffect(() => { chartHeightRef.current = chartHeight }, [chartHeight])
  const incomeByDay = useRef<Map<string, number>>(new Map())

  const { spending: spendingData } = useMemo(() => {
    const result = transformData(data, new Set())
    const map = new Map<string, number>()
    for (const t of data) {
      let inc = 0
      for (const [k, v] of Object.entries(t)) {
        if (k === 'Income') inc += v as number
      }
      if (inc > 0) map.set(t.period, inc)
    }
    incomeByDay.current = map
    const incBars = result.spending.map(d => ({
      time: d.time, value: map.get(d.time as string) || 0, color: getCssVar('--chart-income'),
    }))
    return { ...result, incomeBarData: incBars }
  }, [data, dark])

  const defaultHover = useMemo(() => {
    const bucket = buckets.find(item => item.period === selectedPeriod) ?? buckets.find(item => item.end_date >= startDate && item.start_date <= endDate)
    return bucket ? { period: bucket.period, income: bucket.credits, spending: bucket.payments, net: bucket.credits - bucket.payments } : null
  }, [buckets, startDate, endDate, selectedPeriod])

  const { bg, text, grid: gridLine } = useMemo(() => ({
    bg: getCssVar('--chart-bg'),
    text: getCssVar('--chart-text'),
    grid: getCssVar('--chart-grid'),
  }), [dark])
  const spendingDataRef = useRef(spendingData)
  spendingDataRef.current = spendingData

  const bracketRef = useRef<HTMLDivElement>(null)
  const dimLeftRef = useRef<HTMLDivElement>(null)
  const dimRightRef = useRef<HTMLDivElement>(null)

  const setHoveredPoint = (next: { period: string; income: number; spending: number; net: number } | null) => {
    const snapshot = next ? `${next.period}|${next.income}|${next.spending}|${next.net}` : null
    if (hoverSnapshotRef.current === snapshot) return
    hoverSnapshotRef.current = snapshot
    setHoverData(next)
  }

  const calendarRange = (from: string, to: string) => {
    const rows = configRef.current.navigatorBuckets
    const first = rows.find(row => row.period >= from) ?? rows[0]
    const last = [...rows].reverse().find(row => row.period <= to) ?? rows[rows.length - 1]
    return { startDate: first?.start_date ?? from, endDate: last?.end_date ?? to }
  }

  const zoomVisibleRange = (deltaY: number) => {
    const chart = chartApiRef.current
    const sd = spendingDataRef.current
    if (!chart || !sd.length) return
    const ts = chart.timeScale()
    const lr = ts.getVisibleLogicalRange()
    if (!lr) return

    const total = sd.length
    const width = lr.to - lr.from
    const center = (lr.from + lr.to) / 2
    const factor = deltaY > 0 ? 1.05 : 0.95
    const newWidth = Math.max(3, Math.min(total, width * factor))
    const newFrom = Math.max(0, center - newWidth / 2)
    const newTo = Math.min(total, center + newWidth / 2)

    skipSync.current = true
    ts.setVisibleLogicalRange({ from: newFrom, to: newTo })
    const range = ts.getVisibleRange()
    if (range) {
      useFilterStore.setState({ ...calendarRange(range.from as string, range.to as string), granularity: null })
    }
    setTimeout(() => { skipSync.current = false }, 50)
  }

  // Create charts
  useEffect(() => {
    if (!chartRef.current || !minimapRef.current) return
    setHoveredPoint(null)

    const chart = createChart(chartRef.current, {
      height: storedChartHeight(),
      layout: { attributionLogo: false, background: { type: ColorType.Solid, color: bg }, textColor: text, fontFamily: 'ui-monospace, monospace' },
      localization: {
        locale: 'en-US',
        priceFormatter: (price: number) => {
          const symbol = getCurrencySymbol(useFilterStore.getState().displayCurrency)
          return privacyMode
            ? `${symbol}xxx`
            : `${price < 0 ? '−' : ''}${symbol}${Math.abs(price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        },
      },
      grid: { vertLines: { color: gridLine }, horzLines: { color: gridLine } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
      crosshair: { vertLine: { labelVisible: false }, horzLine: { visible: false, labelVisible: false } },
      handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: true },
      handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    })
    const spendView = new StackedFlowSeries()
    const spend = chart.addCustomSeries(spendView, {}, 0)
    spend.setData(stacks.spending)
    const coreSeries = chart.addSeries(LineSeries, { color: getCssVar('--text-primary'), lineWidth: 3, priceLineVisible: false, lastValueVisible: false, pointMarkersVisible: true, pointMarkersRadius: 3, crosshairMarkerVisible: true }, 0)
    coreSeries.setData(corePoints)
    coreSeriesRef.current = coreSeries
    chartApiRef.current = chart
    spendSeriesRef.current = spend

    // Minimap — no interaction, no axes
    const mini = createChart(minimapRef.current, {
      height: 40,
      layout: { attributionLogo: false, background: { type: ColorType.Solid, color: bg }, textColor: text },
      localization: { locale: 'en-US' },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      rightPriceScale: { visible: false },
      timeScale: { visible: false },
      handleScroll: false,
      handleScale: false,
      crosshair: { vertLine: { visible: false }, horzLine: { visible: false } },
    })
    const miniSpend = mini.addSeries(HistogramSeries, { lastValueVisible: false })
    miniSpend.setData(spendingData.map(d => ({ ...d, color: getCssVar('--chart-spending') })))
    miniSpendRef.current = miniSpend
    mini.timeScale().fitContent()

    // Hover
    chart.subscribeCrosshairMove((param) => {
      if (!pointerInsideRef.current || !param.point || param.point.x < 0 || param.point.y < 0 || !param.time || !param.seriesData) {
        setHoveredPoint(null)
        configRef.current.onHover(null, null, 'outflow')
        return
      }
      const bucket = configRef.current.buckets.find(item => item.period === param.time)
      if (!bucket) {
        setHoveredPoint(null)
        configRef.current.onHover(null, null, 'outflow')
        return
      }
      const side = 'outflow' as const
      const name = param.point ? spendView.categoryAt(param.point.x, param.point.y) : null
      configRef.current.onHover(bucket, name, side)
      setHoveredPoint({ period: bucket.period, income: bucket.credits, spending: bucket.payments, net: bucket.credits - bucket.payments })
    })

    chart.subscribeClick(param => {
      const bucket = configRef.current.buckets.find(item => item.period === param.time)
      if (!bucket) return
      configRef.current.onBucketClick(bucket, param.point ? spendView.categoryAt(param.point.x, param.point.y) : null)
    })

    // Sync chart scroll → local bracket (instant) + store (debounced)
    let debounce: ReturnType<typeof setTimeout> | null = null
    chart.timeScale().subscribeVisibleLogicalRangeChange((lr) => {
      if (skipSync.current || !lr) return
      // Clamp to data bounds
      const total = spendingDataRef.current.length
      if (lr.from < 0 || lr.to > total) {
        const width = lr.to - lr.from
        let from = Math.max(0, lr.from)
        let to = Math.min(total, lr.to)
        if (to - from < width) {
          if (from === 0) to = Math.min(total, width)
          else from = Math.max(0, to - width)
        }
        skipSync.current = true
        chart.timeScale().setVisibleLogicalRange({ from, to })
        setTimeout(() => { skipSync.current = false }, 50)
        return
      }
      const range = chart.timeScale().getVisibleRange()
      if (range) {
        if (debounce) clearTimeout(debounce)
        debounce = setTimeout(() => {
          if (!useFilterStore.getState().granularity) {
            useFilterStore.setState(calendarRange(range.from as string, range.to as string))
          }
        }, 100)
      }
    })

    // Set initial visible range
    const { startDate, endDate } = useFilterStore.getState()
    try { chart.timeScale().setVisibleRange({ from: startDate as Time, to: endDate as Time }) } catch {}

    // Ctrl/Cmd + scroll to zoom (prevent accidental zoom while scrolling page)
    const chartEl = chartRef.current
    const wheelHandler = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      zoomVisibleRange(e.deltaY)
    }
    chartEl.addEventListener('wheel', wheelHandler, { passive: false })
    const enterPlot = () => { pointerInsideRef.current = true }
    const leavePlot = () => {
      pointerInsideRef.current = false
      chart.clearCrosshairPosition()
      setHoveredPoint(null)
      configRef.current.onHover(null, null, 'outflow')
    }
    const visibilityChanged = () => { if (document.hidden) leavePlot() }
    chartEl.addEventListener('pointerenter', enterPlot)
    chartEl.addEventListener('pointerleave', leavePlot)
    chartEl.addEventListener('pointercancel', leavePlot)
    window.addEventListener('blur', leavePlot)
    document.addEventListener('visibilitychange', visibilityChanged)

    // Resize observer
    const ro = new ResizeObserver(() => {
      if (chartRef.current) chart.applyOptions({ width: chartRef.current.clientWidth })
      if (minimapRef.current) mini.applyOptions({ width: minimapRef.current.clientWidth })
    })
    ro.observe(chartRef.current)
    ro.observe(minimapRef.current)

    return () => {
      pointerInsideRef.current = false
      ro.disconnect()
      chartEl.removeEventListener('wheel', wheelHandler)
      chartEl.removeEventListener('pointerenter', enterPlot)
      chartEl.removeEventListener('pointerleave', leavePlot)
      chartEl.removeEventListener('pointercancel', leavePlot)
      window.removeEventListener('blur', leavePlot)
      document.removeEventListener('visibilitychange', visibilityChanged)
      chart.remove()
      mini.remove()
    }
  }, [dark, privacyMode, displayCurrency])

  // Sync store → chart
  // Update data and sync visible range together
  useEffect(() => {
    if (!spendSeriesRef.current || !chartApiRef.current) return
    spendSeriesRef.current.setData(stacks.spending)
    coreSeriesRef.current?.setData(corePoints)
    const miniData = spendingData.map(d => ({ ...d, color: getCssVar('--chart-spending') }))
    miniSpendRef.current?.setData(miniData)
    skipSync.current = true
    try { chartApiRef.current.timeScale().setVisibleRange({ from: startDate as Time, to: endDate as Time }) } catch {}
    setTimeout(() => { skipSync.current = false }, 1000)
  }, [stacks, corePoints, spendingData, startDate, endDate])

  useEffect(() => {
    // The chart's recursive options merge does not overwrite a string with null.
    // Empty strings explicitly clear custom hover and selection options.
    spendSeriesRef.current?.applyOptions({ highlightedCategory: highlightedCategory ?? '', selectedPeriod: selectedPeriod ?? '', selectionColor: text })
  }, [highlightedCategory, selectedPeriod, text, dark, privacyMode, displayCurrency])

  useEffect(() => {
    if (!selectedPeriod || !coreSeriesRef.current) return
    const markers = createSeriesMarkers(coreSeriesRef.current, [{ time: selectedPeriod as Time, position: 'aboveBar', shape: 'circle', color: text, text: 'Transactions', size: 1 }])
    return () => markers.detach()
  }, [selectedPeriod, corePoints, text, dark, privacyMode, displayCurrency])

  // Resize chart height
  useEffect(() => {
    if (!chartApiRef.current) return
    chartApiRef.current.applyOptions({ height: chartHeight })
  }, [chartHeight])

  // Forward minimap wheel → main chart zoom (prevent page scroll)
  useEffect(() => {
    const el = minimapWrapRef.current
    if (!el) return
    const handler = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      e.stopPropagation()
      zoomVisibleRange(e.deltaY)
    }
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [])

  // Bracket position — initial from store
  const bracket = useMemo(() => {
    if (!spendingData.length) return { left: 0, width: 100 }
    const rows = configRef.current.navigatorBuckets
    const first = Math.max(0, rows.findIndex(row => row.end_date >= startDate))
    const lastFound = rows.map(row => row.start_date <= endDate).lastIndexOf(true)
    const last = Math.max(first, lastFound)
    return { left: first / rows.length * 100, width: Math.max(2, (last - first + 1) / rows.length * 100) }
  }, [spendingData, startDate, endDate])

  const selectNavigatorRange = (left: number, width: number) => {
    const rows = configRef.current.navigatorBuckets
    if (!rows.length) return
    const first = rows[Math.max(0, Math.min(rows.length - 1, Math.floor(left / 100 * rows.length)))]
    const last = rows[Math.max(0, Math.min(rows.length - 1, Math.ceil((left + width) / 100 * rows.length) - 1))]
    useFilterStore.setState({ startDate: first.start_date, endDate: last.end_date, granularity: null })
  }

  // Minimap drag handlers
  const minimapDrag = useRef<{ startX: number; startLeft: number; startWidth: number; type: 'move' | 'left' | 'right' } | null>(null)

  const onMinimapPointerDown = (e: React.PointerEvent, type: 'move' | 'left' | 'right') => {
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    minimapDrag.current = { startX: e.clientX, startLeft: bracket.left, startWidth: bracket.width, type }
  }

  const onMinimapPointerMove = (e: React.PointerEvent) => {
    const drag = minimapDrag.current
    const container = minimapWrapRef.current
    if (!drag || !container || !spendingData.length) return
    const rect = container.getBoundingClientRect()
    const dxPct = ((e.clientX - drag.startX) / rect.width) * 100
    let newLeft = drag.startLeft, newWidth = drag.startWidth
    if (drag.type === 'move') {
      newLeft = Math.max(0, Math.min(100 - drag.startWidth, drag.startLeft + dxPct))
    } else if (drag.type === 'left') {
      newLeft = Math.max(0, Math.min(drag.startLeft + drag.startWidth - 2, drag.startLeft + dxPct))
      newWidth = drag.startWidth - (newLeft - drag.startLeft)
    } else {
      newWidth = Math.max(2, Math.min(100 - drag.startLeft, drag.startWidth + dxPct))
    }
    selectNavigatorRange(newLeft, newWidth)
  }

  const onMinimapPointerUp = () => { minimapDrag.current = null }

  const onMinimapClick = (e: React.MouseEvent) => {
    if (!minimapWrapRef.current || !spendingData.length) return
    const rect = minimapWrapRef.current.getBoundingClientRect()
    const clickPct = ((e.clientX - rect.left) / rect.width) * 100
    const halfW = bracket.width / 2
    const newLeft = Math.max(0, Math.min(100 - bracket.width, clickPct - halfW))
    selectNavigatorRange(newLeft, bracket.width)
  }

  // Income ticks
  const incomeTicks = useMemo(() => {
    if (!spendingData.length) return []
    const entries = Array.from(incomeByDay.current.entries())
    if (!entries.length) return []
    const maxInc = Math.max(...entries.map(([, v]) => v), 1)
    return entries.map(([day, amt]) => ({
      day,
      x: (spendingData.findIndex(item => item.time === day) + 0.5) / spendingData.length * 100,
      height: Math.max(10, (amt / maxInc) * 90),
    }))
  }, [spendingData])

  const d = (hoverData && buckets.some(bucket => bucket.period === hoverData.period) ? hoverData : null) || defaultHover

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-0">
          <h2 className="text-sm font-mono font-bold">Flow + trends</h2>
          {filterButton}
        </div>
        {d && (
          <div className="flex flex-nowrap gap-4 text-sm font-mono font-bold" style={{ color: 'var(--text-primary)' }}>
            <span className="min-w-[110px]">{d.period}</span>
            <span className="min-w-[175px] whitespace-nowrap">I: <span style={{ color: 'var(--color-positive)' }}>{fmt(d.income)}</span></span>
            <span className="min-w-[175px] whitespace-nowrap">O: <span style={{ color: 'var(--color-negative)' }}>{fmt(d.spending)}</span></span>
            <span className="min-w-[175px] whitespace-nowrap">N: <span style={{ color: d.net >= 0 ? 'var(--color-positive)' : 'var(--color-negative)' }}>{fmt(d.net)}</span></span>
          </div>
        )}
      </div>
      <div className="text-[10px] text-[var(--text-muted)] mb-1">Total line: core expenses across all categories</div>
      <div ref={chartRef} onPointerLeave={() => { setHoveredPoint(null); configRef.current.onHover(null, null, 'outflow') }} />
      {/* Minimap */}
      <div ref={minimapWrapRef} className="relative mt-1 select-none"
        onClick={onMinimapClick} onPointerMove={onMinimapPointerMove} onPointerUp={onMinimapPointerUp}>
        <div ref={minimapRef} />
        {/* Income ticks */}
        {incomeTicks.map(t => (
          <div key={t.day} className="absolute bottom-0 w-px z-[5] pointer-events-none" style={{ left: `${t.x}%`, height: `${t.height}%`, background: 'var(--color-positive)' }} />
        ))}
        {/* Dim overlays */}
        <div ref={dimLeftRef} className="absolute inset-y-0 left-0 z-10 pointer-events-none" style={{ width: `${bracket.left}%`, background: 'var(--overlay-dim)' }} />
        <div ref={dimRightRef} className="absolute inset-y-0 right-0 z-10 pointer-events-none" style={{ width: `${Math.max(0, 100 - bracket.left - bracket.width)}%`, background: 'var(--overlay-dim)' }} />
        {/* Bracket */}
        <div ref={bracketRef} className="absolute inset-y-0 z-20 cursor-grab active:cursor-grabbing"
          style={{ left: `${bracket.left}%`, width: `${bracket.width}%` }}
          onClick={e => e.stopPropagation()}
          onPointerDown={e => onMinimapPointerDown(e, 'move')}>
          <div className="absolute left-0 inset-y-0 w-1.5 cursor-ew-resize z-30" style={{ background: 'var(--border-strong)' }}
            onPointerDown={e => { e.stopPropagation(); onMinimapPointerDown(e, 'left') }} />
          <div className="absolute right-0 inset-y-0 w-1.5 cursor-ew-resize z-30" style={{ background: 'var(--border-strong)' }}
            onPointerDown={e => { e.stopPropagation(); onMinimapPointerDown(e, 'right') }} />
          <div className="absolute inset-0 border" style={{ borderColor: 'var(--border-soft)' }} />
        </div>
      </div>
      {/* Resize handle */}
      <div className="flex justify-center cursor-row-resize select-none py-1 group"
        onDoubleClick={() => setChartHeight(defaultChartHeight())}
        onPointerDown={(e) => {
          e.preventDefault()
          const startY = e.clientY
          const startH = chartHeight
          const onMove = (ev: PointerEvent) => setChartHeight(Math.max(150, Math.min(600, startH + ev.clientY - startY)))
          const onUp = () => {
            window.removeEventListener('pointermove', onMove)
            window.removeEventListener('pointerup', onUp)
            // Persist on release rather than on every move: one write per drag, and the
            // height survives a reload, which it previously did not.
            try { window.localStorage.setItem(CHART_HEIGHT_KEY, String(chartHeightRef.current)) } catch { /* storage unavailable */ }
          }
          window.addEventListener('pointermove', onMove)
          window.addEventListener('pointerup', onUp)
        }}>
        <div className="w-10 h-1 rounded-full transition-colors" style={{ background: 'var(--border-default)' }} />
      </div>
    </div>
  )
}
