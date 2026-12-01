import type { ExpenseBucket } from './api'

export function isCoreCategory(category: string, includeRent: boolean) {
  const top = category.split('/')[0]
  return !['Income', 'Salary', 'Investment', 'Remittance', 'Credit Card'].includes(top) && (includeRent || top !== 'Rent')
}

export function buildSpendingPoints(buckets: ExpenseBucket[]) {
  let cumulative = 0
  return buckets.map(bucket => {
    // Preserve conversion precision between periods, rounding only for display.
    cumulative += bucket.core_expense
    return { ...bucket, coreTotal: Math.round(bucket.core_expense * 100) / 100, cumulativeCore: Math.round(cumulative * 100) / 100 }
  })
}

/** Click toggles visibility; modifier-click focuses one category. Null means all. */
export function toggleChartCategory(current: ReadonlySet<string> | null, name: string, categories: readonly string[], focusOnly = false): Set<string> | null {
  if (focusOnly) return current?.size === 1 && current.has(name) ? null : new Set([name])
  const next = new Set(current ?? categories)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  return next.size && next.size !== categories.length ? next : null
}

/** Calendar slots with no recorded transactions are empty bars, not interpolated balances. */
export function fillFlowPeriods(buckets: ExpenseBucket[], resolution: string, endDate: string): ExpenseBucket[] {
  if (!buckets.length) return []
  const byPeriod = new Map(buckets.map(bucket => [bucket.period, bucket]))
  const result: ExpenseBucket[] = []
  const cursor = new Date(`${buckets[0].period}T00:00:00Z`)
  while (cursor.toISOString().slice(0, 10) <= endDate) {
    const period = cursor.toISOString().slice(0, 10)
    const next = new Date(cursor)
    if (resolution === 'daily' || resolution === 'weekly') next.setUTCDate(next.getUTCDate() + (resolution === 'weekly' ? 7 : 1))
    else next.setUTCMonth(next.getUTCMonth() + (resolution === 'yearly' ? 12 : resolution === 'quarterly' ? 3 : 1))
    const finish = new Date(next.getTime() - 86400000).toISOString().slice(0, 10)
    result.push(byPeriod.get(period) ?? { period, start_date: period, end_date: finish < endDate ? finish : endDate, partial: finish > endDate, payments: 0, credits: 0, expense: 0, core_expense: 0, count: 0, categories: {}, category_payments: {}, category_credits: {} })
    cursor.setTime(next.getTime())
  }
  return result
}

// Fixed assignments keep a category's color unchanged when filters hide other series.
const SERIES_COLORS: Record<string, string> = {
  Salary: '#34d399', Investment: '#2dd4bf', Remittance: '#a3e635',
  Loan: '#fbbf24', Rent: '#fb923c', Dining: '#60a5fa',
  Groceries: '#4ade80', Transportation: '#a78bfa', Health: '#f472b6',
  Shopping: '#22d3ee', Subscriptions: '#e879f9', Personal: '#818cf8',
  Tax: '#f87171', Uncategorized: '#94a3b8', 'Credit Card': '#fb7185',
  Government: '#c4b5fd', Utilities: '#38bdf8', Income: '#6ee7b7',
}
export function seriesColor(name: string) {
  if (SERIES_COLORS[name]) return SERIES_COLORS[name]
  const hash = [...name].reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 0)
  return `hsl(${hash % 360} 70% 65%)`
}
