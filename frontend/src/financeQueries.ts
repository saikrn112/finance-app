import type { QueryClient } from '@tanstack/react-query'

// Category edits affect every date/resolution variant, including cached views
// that are not currently mounted. Active views refetch; inactive views go stale.
const transactionViews = [
  'transactions', 'summary', 'by-category', 'by-merchant', 'trends', 'all-trends',
  'expense-buckets', 'flow-history', 'category-trends',
  'project', 'projects', 'transaction-category-options', 'uncategorized-review',
  'subscriptions', 'recurring-catalog', 'recurring-trends', 'recurring-detail',
] as const

export async function invalidateTransactionViews(client: QueryClient) {
  await Promise.all([
    ...transactionViews.map(key => client.invalidateQueries({ queryKey: [key] })),
    client.invalidateQueries({ queryKey: ['getting-started', 'uncategorized'] }),
  ])
}
