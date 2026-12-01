import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { QueryClient, QueryObserver } from '@tanstack/react-query'

const source = readFileSync(new URL('../src/financeQueries.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
const { invalidateTransactionViews } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
let category = 'Uncategorized'
const activeKeys = [
  ['expense-buckets', '2024', 'monthly'], ['flow-history', 'monthly'],
  ['category-trends', '2024'], ['summary', '2024'], ['by-category', '2024'],
  ['by-merchant', '2024'], ['transactions', '2024'], ['all-trends', '2024'],
]
const observers = activeKeys.map(queryKey => new QueryObserver(client, { queryKey, queryFn: async () => ({ category }) }))
const unsubscribers = observers.map(observer => observer.subscribe(() => {}))
await Promise.all(observers.map(observer => observer.refetch()))
const inactiveKey = ['expense-buckets', '2023', 'yearly']
client.setQueryData(inactiveKey, { category })
client.setQueryData(['settings'], { unchanged: true })
for (const next of ['Personal/Gym', 'Uncategorized']) {
  category = next // edit, then undo
  await invalidateTransactionViews(client)
  for (const key of activeKeys) assert.equal(client.getQueryData(key).category, next, JSON.stringify(key))
  assert.equal(client.getQueryState(inactiveKey).isInvalidated, true)
  assert.equal(client.getQueryState(['settings']).isInvalidated, false)
  const refreshed = await client.fetchQuery({ queryKey: inactiveKey, queryFn: async () => ({ category }) })
  assert.equal(refreshed.category, next)
}
unsubscribers.forEach(unsubscribe => unsubscribe())
client.clear()
console.log('Category edits and undo refresh active analytics immediately; cached periods/resolutions refetch on reuse.')
