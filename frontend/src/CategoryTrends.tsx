import { Fragment, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { ChevronDown, ChevronRight, X } from 'lucide-react'
import { api, type CategoryTrendRow, type CategoryTrendYear } from './api'
import { useFilterStore } from './store'
import { formatCurrency } from './privacy'
import { getCategoryColor } from './colors'

export { isCoreCategory } from './spendingSeries'

export function CategoryTrends({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const [sameDates, setSameDates] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const store = useFilterStore()
  const { accounts, coreExpensesOnly, includeRentInCoreExpenses, displayCurrency, privacyMode, category } = store
  const asOf = format(new Date(), 'yyyy-MM-dd')
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['category-trends', asOf, sameDates, accounts ? [...accounts].sort().join(',') : '', coreExpensesOnly, includeRentInCoreExpenses, displayCurrency],
    queryFn: () => api.getCategoryTrends(asOf, sameDates, accounts, coreExpensesOnly, includeRentInCoreExpenses, displayCurrency),
    enabled: open, staleTime: 60_000,
  })
  const fmt = (n: number) => formatCurrency(n, privacyMode, { currency: displayCurrency })
  const years = data?.years || [], rows = data?.categories || []
  const parents = rows.filter(r => !r.parent).sort((a, b) => b.values.reduce((n, v) => n + Math.abs(v.expense), 0) - a.values.reduce((n, v) => n + Math.abs(v.expense), 0))
  const total: CategoryTrendRow = { category: 'Total', parent: null, values: data?.totals || [] }
  const scrollLedger = () => requestAnimationFrame(() => document.getElementById('dashboard-ledger')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  const drill = (selected: string | null, year: CategoryTrendYear) => {
    useFilterStore.getState().updateFilterSelection({ category: selected, search: '', granularity: 'yearly', anchor: new Date(year.year, 0, 1), startDate: year.start_date, endDate: year.end_date })
    scrollLedger()
  }
  const renderRow = (row: CategoryTrendRow, child = false, isTotal = false) => {
    const children = rows.filter(r => r.parent === row.category)
    const points = years.map(y => row.values.find(v => v.year === y.year))
    const scale = Math.max(...points.map(p => Math.abs(p?.expense || 0)), 1)
    return <tr key={row.category} className={`border-t border-[var(--border-default)] ${isTotal ? 'font-semibold' : ''} ${category === row.category ? 'app-selected' : ''}`}>
      <th scope="row" className={`sticky left-0 z-10 bg-[var(--surface-primary)] text-left py-2 pr-3 font-normal ${child ? 'pl-7' : 'pl-2'}`}>
        <div className="flex items-center gap-1">
          {!child && !isTotal && children.length > 0 ? <button className="app-hover rounded p-1" aria-label={`${expanded.has(row.category) ? 'Collapse' : 'Expand'} ${row.category}`} aria-expanded={expanded.has(row.category)} onClick={() => setExpanded(old => { const next = new Set(old); if (next.has(row.category)) next.delete(row.category); else next.add(row.category); return next })}>{expanded.has(row.category) ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button> : <span className="w-[21px] shrink-0" />}
          <span className="h-2 w-2 rounded-full shrink-0" style={{ background: getCategoryColor(row.category.split('/')[0]) }} />
          <button className="text-left app-hover rounded px-1 py-0.5" title="Filter transactions in the current period" onClick={() => { store.setCategory(isTotal ? null : row.category); store.setSearch(''); scrollLedger() }}>{child ? row.category.split('/').slice(1).join('/') : row.category}</button>
        </div>
      </th>
      <td className="px-3" aria-label={`${row.category} trend`}>{privacyMode ? <span className="text-slate-500">•••</span> : <svg width="84" height="26" viewBox="0 0 84 26" aria-hidden="true">
        {points.slice(1).map((p, i) => p && points[i] ? <line key={i} x1={4 + i * 76 / Math.max(years.length - 1, 1)} y1={13 - points[i]!.expense / scale * 10} x2={4 + (i + 1) * 76 / Math.max(years.length - 1, 1)} y2={13 - p.expense / scale * 10} stroke={getCategoryColor(row.category.split('/')[0])} strokeWidth="2" /> : null)}
        {points.map((p, i) => p ? <circle key={i} cx={4 + i * 76 / Math.max(years.length - 1, 1)} cy={13 - p.expense / scale * 10} r="2.5" fill={getCategoryColor(row.category.split('/')[0])} /> : null)}
      </svg>}</td>
      {years.map((year, index) => {
        const value = row.values.find(v => v.year === year.year), previous = row.values.find(v => v.year === year.year - 1)
        const comparable = index > 0 && !year.starts_late && !years[index - 1].starts_late && (sameDates || !year.is_current)
        const delta = comparable && previous && previous.expense > 0 && value && value.expense >= 0 ? (value.expense / previous.expense - 1) * 100 : null
        const selected = (isTotal ? !category : category === row.category) && store.startDate === year.start_date && store.endDate === year.end_date
        return <td key={year.year} className="px-1 py-1 text-right">{value?.count ? <button aria-label={`${row.category}, ${year.year}, ${fmt(value.expense)}. View transactions`} aria-pressed={selected} className={`w-full rounded px-3 py-2 app-hover ${selected ? 'app-selected ring-1 ring-[var(--border-default)]' : ''}`} onClick={() => drill(isTotal ? null : row.category, year)} title={isTotal ? 'View this year’s transactions' : `${value.count} transactions · Payments ${fmt(value.payments)} · Credits ${fmt(value.credits)}`}>
          <span className={`block whitespace-nowrap ${value.expense < 0 ? 'text-emerald-500' : ''}`}>{fmt(value.expense)}</span><span className="block text-[10px] text-slate-500 h-3.5">{!privacyMode && delta !== null ? `${delta > 0 ? '+' : ''}${delta.toFixed(0)}% YoY` : '\u00a0'}</span>
        </button> : <span className="text-slate-500 px-3" title="No recorded transactions">—</span>}</td>
      })}
    </tr>
  }
  return <section id="category-trends" className="app-surface rounded-lg p-4 shadow-sm mb-5 scroll-mt-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <button onClick={onToggle} aria-expanded={open} className="flex items-center gap-2 text-sm font-semibold">{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}Yearly comparison<span className="font-normal text-xs text-slate-500">Across years</span></button>
      {open && <div className="flex flex-wrap items-center gap-4 text-xs">
        <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={coreExpensesOnly} onChange={e => store.setCoreExpensesOnly(e.target.checked)} />Core expenses</label>
        {coreExpensesOnly && <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={includeRentInCoreExpenses} onChange={e => store.setIncludeRentInCoreExpenses(e.target.checked)} />Include rent</label>}
        <label className="flex items-center gap-1.5 cursor-pointer" title="Compare January 1 through today’s month and day in every year"><input type="checkbox" checked={sameDates} onChange={e => setSameDates(e.target.checked)} />Same dates each year</label>
        <button className="app-hover rounded p-1" onClick={onToggle} aria-label="Close yearly comparison"><X size={14} /></button>
      </div>}
    </div>
    {open && <>
      <p className="text-xs text-slate-500 mt-2 mb-3">{coreExpensesOnly ? 'Core spending' : 'Net outflow'} across all recorded years for the selected accounts. Payments less credits; negative amounts mean net credits. Click a year amount to inspect transactions below.</p>
      {isPending ? <p role="status" className="py-8 text-sm text-slate-500">Loading category trends…</p> : isError ? <div role="alert" className="py-4 text-sm">Could not load trends. <button className="text-blue-500 underline" onClick={() => refetch()}>Try again</button></div> : !years.length ? <p className="py-8 text-sm text-slate-500">No recorded transactions for these accounts.</p> : <div className="overflow-x-auto overscroll-contain">
        <table className="w-full text-xs" style={{ fontVariantNumeric: 'tabular-nums' }} aria-label="Yearly category spending comparison">
          <thead><tr className="text-slate-500"><th scope="col" className="sticky left-0 z-10 bg-[var(--surface-primary)] min-w-44 text-left p-2 font-medium">Category</th><th scope="col" className="font-medium px-3 text-left">Trend</th>
            {years.map(y => <th scope="col" key={y.year} className="min-w-28 text-right px-4 pb-2 font-medium" title={`Recorded activity: ${y.first_date || 'none'} to ${y.last_date || 'none'}`}><span className="block text-[var(--text-primary)]">{y.year}</span><span className="text-[10px]">{y.starts_late ? `From ${y.first_date?.slice(5) || '—'}` : sameDates || y.is_current ? `Through ${y.end_date.slice(5)}` : 'Calendar year'}</span></th>)}
          </tr></thead>
          <tbody>{renderRow(total, false, true)}{parents.map(row => <Fragment key={row.category}>{renderRow(row)}{expanded.has(row.category) && rows.filter(r => r.parent === row.category).map(row => renderRow(row, true))}</Fragment>)}</tbody>
        </table>
        <p className="text-[10px] text-slate-500 mt-3">— means no recorded activity. Earlier history may be incomplete. YoY changes are hidden for partial-year comparisons; use “Same dates each year” to compare the current year.</p>
      </div>}
    </>}
  </section>
}
