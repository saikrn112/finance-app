import type { SidebarAccount } from './api'

export function currentNetWorth(accounts: readonly SidebarAccount[]) {
  const totals = { bank_accounts: 0, credit_cards: 0, brokerage: 0, retirement: 0, total: 0 }
  const rows = accounts.filter(account => account.balance !== null).map(account => {
    const group = account.group === 'bank_account' ? 'bank_accounts' : account.group === 'credit_card' ? 'credit_cards' : account.group === 'retirement' ? 'retirement' : 'brokerage'
    const current = account.balance ?? 0
    totals[group] += current
    totals.total += current
    return { key: account.account_key || account.source_key || account.source, label: account.source, group,
      current, history_mode: 'latest_only' as const, asOf: account.balance_observed_at ?? account.balance_as_of ?? account.plaid_synced_at?.slice(0, 10) ?? account.statements_through ?? account.last_synced?.slice(0, 10),
      reported: account.snapshot_balance !== null,
      tracked: account.group === 'bank_account' || account.group === 'credit_card' ? account.ledger_balance : null }
  })
  return { rows, totals }
}
