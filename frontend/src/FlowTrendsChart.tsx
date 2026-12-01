import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, type ChartResolution, type ExpenseBucket, type TransactionDrilldown } from './api'
import { useFilterStore } from './store'
import { formatCurrency } from './privacy'
import { CategorizedFlowChart } from './CategorizedFlowChart'
import { seriesColor } from './spendingSeries'
import { fillFlowPeriods, isCoreCategory, toggleChartCategory } from './spendingSeries'

const resolutions: ChartResolution[] = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly']
export function FlowTrendsChart({ categoryOrder, onDrillDown, focusedCategories, transactionPeriod }: { transactionPeriod: TransactionDrilldown | null; categoryOrder: string[]; focusedCategories: string[] | null; onDrillDown: (selection: TransactionDrilldown | null) => void }) {
  const store = useFilterStore()
  const { startDate, endDate, accounts, category, coreExpensesOnly, includeRentInCoreExpenses, displayCurrency, privacyMode, dark } = store
  const [resolution, setResolution] = useState<ChartResolution>('monthly')
  const selected = useMemo(() => focusedCategories?.length ? new Set(focusedCategories) : null, [focusedCategories])
  const [hover, setHover] = useState<{ bucket: ExpenseBucket; category: string | null; side: 'outflow' | 'inflow' } | null>(null)
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null)
  const scope = [resolution, accounts ? [...accounts].sort().join(',') : '', category, coreExpensesOnly, includeRentInCoreExpenses, displayCurrency]
  const hoverResetKey = JSON.stringify([...scope, startDate, endDate, dark])
  useEffect(() => {
    setHover(null)
    setHoveredCategory(null)
  }, [hoverResetKey])
  useEffect(() => {
    const clear = () => { setHover(null); setHoveredCategory(null) }
    window.addEventListener('blur', clear)
    return () => window.removeEventListener('blur', clear)
  }, [])
  const today = new Date().toISOString().slice(0, 10)
  const historyEnd = endDate > today ? endDate : today
  const yearEnd = `${today.slice(0, 4)}-12-31`
  const queryEnd = endDate > yearEnd ? endDate : yearEnd
  // Full observed history stays available to the navigator when the global range narrows.
  const history = useQuery({ queryKey: ['flow-history', ...scope, queryEnd], queryFn: () => api.getExpenseBuckets('1900-01-01', queryEnd, resolution, accounts, category, coreExpensesOnly, includeRentInCoreExpenses, displayCurrency), staleTime: 60_000 })
  const range = useQuery({ queryKey: ['expense-buckets', startDate, endDate, ...scope], placeholderData: (previous, query) => JSON.stringify(query?.queryKey.slice(3)) === JSON.stringify(scope) ? previous : undefined, queryFn: () => api.getExpenseBuckets(startDate, endDate, resolution, accounts, category, coreExpensesOnly, includeRentInCoreExpenses, displayCurrency), staleTime: 60_000 })
  const full = useMemo(() => fillFlowPeriods(history.data ?? [], resolution, historyEnd), [history.data, resolution, historyEnd])
  const visible = range.data ?? []
  const categories = useMemo(() => [...new Set([...categoryOrder.filter(name => !coreExpensesOnly || isCoreCategory(name, includeRentInCoreExpenses)), ...full.flatMap(bucket => Object.keys(bucket.categories))])].sort((a, b) => {
    const ai = categoryOrder.indexOf(a), bi = categoryOrder.indexOf(b)
    return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || a.localeCompare(b)
  }), [full, categoryOrder, coreExpensesOnly, includeRentInCoreExpenses])
  const names = useMemo(() => {
    const focus = category ? new Set([category.split('/')[0]]) : selected
    const available = focus ? categories.filter(name => focus.has(name)) : []
    return available.length ? available : categories
  }, [categories, selected, category])
  const data = useMemo(() => full.map(bucket => ({ period: bucket.period, total: bucket.payments, Spending: bucket.payments, Income: bucket.credits })), [full])
  const buckets = useMemo(() => {
    if (range.isPlaceholderData) return full
    const clipped = new Map(visible.map(bucket => [bucket.period, bucket]))
    return full.map(bucket => bucket.end_date < startDate || bucket.start_date > endDate ? bucket : clipped.get(bucket.period) ?? {
      ...bucket, payments: 0, credits: 0, expense: 0, core_expense: 0, count: 0, categories: {}, category_payments: {}, category_credits: {},
    })
  }, [full, visible, startDate, endDate, range.isPlaceholderData])
  const selectedBucket = transactionPeriod ? buckets.find(bucket => bucket.start_date === transactionPeriod.startDate && bucket.end_date === transactionPeriod.endDate) ?? null : null
  const activeBucket = hover?.bucket ?? selectedBucket
  const fmt = (value: number) => formatCurrency(value, privacyMode, { currency: displayCurrency })
  const amounts = activeBucket?.categories ?? Object.fromEntries(categories.map(name => [name, visible.reduce((sum, bucket) => sum + (bucket.categories[name] ?? 0), 0)]))
  const core = activeBucket ? activeBucket.core_expense : visible.reduce((sum, bucket) => sum + bucket.core_expense, 0)
  const cumulative = visible.filter(bucket => !activeBucket || bucket.period <= activeBucket.period).reduce((sum, bucket) => sum + bucket.core_expense, 0)
  const highlighted = hoveredCategory ?? hover?.category ?? null
  const selectionAmount = highlighted ? amounts[highlighted] ?? 0 : coreExpensesOnly && names.length === categories.length ? core : names.reduce((sum, name) => sum + (amounts[name] ?? 0), 0)
  const periodLabel = activeBucket ? `${activeBucket.start_date} – ${activeBucket.end_date}` : `${startDate} – ${endDate}`
  const selectCategories = (next: Set<string> | null) => {
    onDrillDown(next ? { startDate, endDate, category, categories: [...next] } : null)
  }
  const openBucket = (bucket: ExpenseBucket, name: string | null) => {
    onDrillDown({ category, categories: name ? [name] : selected ? names : undefined, startDate: bucket.start_date, endDate: bucket.end_date })
  }
  return <div onPointerLeave={() => { setHover(null); setHoveredCategory(null) }}>
    <div className="flex items-center gap-3 mb-3 text-xs">
      <span className="text-[var(--text-muted)]">Resolution</span>
      <div className="flex rounded-md border border-[var(--border-default)] p-0.5" role="group" aria-label="Flow point resolution">
        {resolutions.map(value => <button key={value} aria-pressed={value === resolution} className={`rounded px-2.5 py-1 capitalize app-hover ${value === resolution ? 'app-selected' : ''}`} onClick={() => { setResolution(value); setHover(null); selectCategories(selected) }}>{value}</button>)}
      </div>
    </div>
    {history.isPending || range.isPending ? <p role="status" className="h-72 flex items-center justify-center text-sm text-[var(--text-muted)]">Loading flow…</p> : history.isError || range.isError ? <div role="alert">Could not load flow. <button className="underline" onClick={() => { history.refetch(); range.refetch() }}>Try again</button></div> : !full.length ? <p className="h-72 flex items-center justify-center text-sm text-[var(--text-muted)]">No recorded transactions match these filters.</p> : <>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-2 mb-4 py-3 border-y border-[var(--border-default)] font-mono" aria-label="Flow spending value readout">
        <div className="min-w-0"><div className="text-[10px] text-[var(--text-muted)] uppercase">{hover ? 'Hover preview' : selectedBucket ? 'Transaction period' : 'Overview range'}</div><div className="text-sm font-semibold h-6 truncate">{periodLabel}</div></div>
        <div><div className="text-[10px] text-[var(--text-muted)] uppercase">Core total · all categories</div><div className="text-sm font-semibold h-6">{fmt(core)}</div></div>
        <div className="min-w-0"><div className="text-[10px] text-[var(--text-muted)] uppercase truncate">{highlighted || (names.length === 1 ? names[0] : `${names.length} selected categories`)}</div><div className="text-sm font-semibold h-6" style={{ color: highlighted ? seriesColor(highlighted) : 'var(--text-primary)' }}>{fmt(selectionAmount)}</div></div>
        <div><div className="text-[10px] text-[var(--text-muted)] uppercase">Cumulative core · overview</div><div className="text-sm font-semibold h-6">{fmt(cumulative)}</div></div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2 mb-4" role="group" aria-label="Flow categories">
        {categories.map(name => {
          const hidden = !names.includes(name)
          return <button key={name} aria-pressed={!hidden} onMouseEnter={() => setHoveredCategory(name)} onMouseLeave={() => setHoveredCategory(null)} title="Click to hide/show · ⌘-click to focus (Ctrl-click on Windows)" onClick={event => selectCategories(toggleChartCategory(selected, name, categories, event.metaKey || event.ctrlKey))} className={`rounded-lg border px-3 py-2 text-xs text-left min-w-0 transition-colors focus-visible:ring-2 focus-visible:ring-[var(--text-primary)] ${hidden ? 'text-[var(--text-muted)] border-[var(--border-default)]' : 'border-transparent app-selected'} ${highlighted === name ? 'ring-2 ring-[var(--text-primary)]' : ''}`}>
            <span className="flex items-center gap-2"><span className="inline-block w-4 h-[3px] shrink-0" style={{ background: seriesColor(name) }} /><span className="truncate">{name}</span></span>
            <span className="block pl-6 pt-0.5 font-mono font-semibold tabular-nums">{fmt(amounts[name] ?? 0)}</span>
          </button>
        })}
      </div>
      <CategorizedFlowChart selectedPeriod={selectedBucket?.period ?? null} key={resolution} data={data} buckets={buckets} navigatorBuckets={full} visibleCategories={names} highlightedCategory={highlighted} dark={dark} onBucketClick={openBucket} onHover={(bucket, name, side) => { setHoveredCategory(null); setHover(previous => previous?.bucket === bucket && previous?.category === name && previous?.side === side ? previous : bucket ? { bucket, category: name, side } : null) }} />

    </>}
  </div>
}
