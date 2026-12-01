import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import ts from 'typescript'

const globalFilters = { startDate: '2024-01-01', endDate: '2024-12-31', accounts: new Set(['synthetic_bank']), category: null, search: 'synthetic', coreExpensesOnly: true, includeRentInCoreExpenses: false, displayCurrency: 'USD', filterHistory: [] }
globalThis.__ledgerFilterFixture = globalFilters
const source = readFileSync(new URL('../src/hooks.ts', import.meta.url), 'utf8')
let code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
code = code.replace(/import[^;]*from ['"]@tanstack\/react-query['"];?/, 'const useQuery = options => options;')
  .replace(/import[^;]*from ['"]\.\/api['"];?/, 'const api = { getTransactions: params => params };')
  .replace(/import[^;]*from ['"]\.\/store['"];?/, 'const useFilterStore = () => globalThis.__ledgerFilterFixture;')
const { useTransactions } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
const snapshot = JSON.stringify({ ...globalFilters, accounts: [...globalFilters.accounts] })
const normal = useTransactions()
const narrowed = useTransactions({ startDate: '2024-08-01', endDate: '2024-08-31', category: 'Transportation' })
assert.deepEqual(narrowed.queryFn(), { start_date: '2024-08-01', end_date: '2024-08-31', category: 'Transportation', source: 'synthetic_bank', search: 'synthetic', core_expenses_only: '1', include_rent: '0', currency: 'USD' })
assert.equal(normal.queryFn().start_date, '2024-01-01')
assert.equal(normal.queryFn().end_date, '2024-12-31')
assert.equal(normal.queryFn().category, undefined)
assert.notDeepEqual(normal.queryKey, narrowed.queryKey)
assert.deepEqual(useTransactions(null).queryKey, normal.queryKey)
assert.equal(JSON.stringify({ ...globalFilters, accounts: [...globalFilters.accounts] }), snapshot)
console.log('Ledger drill-down: category/date query isolation, retained global scope, distinct cache keys and Back restoration passed.')

const multi = useTransactions({ startDate: '2024-08-01', endDate: '2024-08-31', category: null, categories: ['Insurance', 'Dining'] })
assert.deepEqual(multi.queryFn().categories, ['Dining', 'Insurance'])
assert.notDeepEqual(multi.queryKey, narrowed.queryKey)
assert.equal(globalFilters.category, null)
console.log('Additive ledger categories are sent as a separate server filter without changing chart scope.')
