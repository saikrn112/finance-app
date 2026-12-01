import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import ts from 'typescript'

const source = readFileSync(new URL('../src/spendingSeries.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } })
const { buildSpendingPoints, toggleChartCategory, fillFlowPeriods } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
const buckets = [
  { period: '2024-01-01', core_expense: 1150.30, categories: { Dining: 100.10, Groceries: 50.20, Rent: 1000, Salary: -2000 } },
  { period: '2024-02-01', core_expense: 20.30, categories: { Dining: -20.10, Shopping: 40.40, Remittance: 300 } },
  { period: '2024-03-01', core_expense: -200, categories: { Dining: -200, 'Credit Card': 500 } },
]
const original = JSON.stringify(buckets)
const withRent = buildSpendingPoints(buckets)
assert.deepEqual(withRent.map(p => p.coreTotal), [1150.30, 20.30, -200])
assert.deepEqual(withRent.map(p => p.cumulativeCore), [1150.30, 1170.60, 970.60])
assert.deepEqual(buildSpendingPoints([{ core_expense: 0.004 }, { core_expense: 0.004 }, { core_expense: 0.004 }]).map(p => p.cumulativeCore), [0, 0.01, 0.01])
assert.deepEqual(buildSpendingPoints(buckets.slice(1)).map(p => p.cumulativeCore), [20.30, -179.70])
assert.deepEqual(buildSpendingPoints([]), [])
assert.equal(JSON.stringify(buckets), original)
console.log('Spending totals: refunds, currency conversion precision, range reset, and immutable inputs passed.')

const categoryNames = ['Rent', 'Dining', 'Groceries']
let selected = toggleChartCategory(null, 'Rent', categoryNames)
assert.deepEqual([...selected], ['Dining', 'Groceries'])
const first = selected
selected = toggleChartCategory(selected, 'Dining', categoryNames)
assert.deepEqual([...selected], ['Groceries'])
assert.deepEqual([...first], ['Dining', 'Groceries'])
assert.equal(toggleChartCategory(selected, 'Groceries', categoryNames), null)
assert.equal(toggleChartCategory(first, 'Rent', categoryNames), null)
selected = toggleChartCategory(null, 'Rent', categoryNames, true)
assert.deepEqual([...selected], ['Rent'])
assert.equal(toggleChartCategory(selected, 'Rent', categoryNames, true), null)
assert.deepEqual([...toggleChartCategory(selected, 'Dining', categoryNames, true)], ['Dining'])
assert.deepEqual([...toggleChartCategory(selected, 'Dining', categoryNames)], ['Rent', 'Dining'])
console.log('Category selection: click hide/show, modifier focus, all/last reset and immutable input passed.')

const sparse = [
  { period: '2024-02-28', start_date: '2024-02-28', end_date: '2024-02-28', payments: 40, credits: 10, expense: 30, core_expense: 30, count: 2, categories: { Dining: 30 }, category_payments: { Dining: 40 }, category_credits: { Dining: 10 } },
  { period: '2024-03-01', start_date: '2024-03-01', end_date: '2024-03-01', payments: 20, credits: 0, expense: 20, core_expense: 20, count: 1, categories: { Dining: 20 }, category_payments: { Dining: 20 }, category_credits: {} },
]
const calendar = fillFlowPeriods(sparse, 'daily', '2024-03-02')
assert.deepEqual(calendar.map(bucket => bucket.period), ['2024-02-28', '2024-02-29', '2024-03-01', '2024-03-02'])
assert.equal(calendar[1].count, 0)
assert.equal(calendar[1].payments, 0)
assert.equal(calendar[0], sparse[0])
assert.equal(calendar.reduce((sum, bucket) => sum + bucket.expense, 0), 50)
const months = fillFlowPeriods([{ ...sparse[0], period: '2024-01-01' }], 'monthly', '2024-03-15')
assert.deepEqual(months.map(bucket => bucket.period), ['2024-01-01', '2024-02-01', '2024-03-01'])
assert.equal(months[1].end_date, '2024-02-29')
assert.equal(months[2].end_date, '2024-03-15')
assert.equal(months[2].partial, true)
assert.deepEqual(fillFlowPeriods([], 'daily', '2024-03-01'), [])
console.log('Flow calendar: leap-day gaps, monthly boundaries, clipped periods, and unchanged observed totals passed.')
