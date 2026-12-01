import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const source = readFileSync(new URL('../src/currentNetWorth.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
const { currentNetWorth } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
const accounts = [
 { account_key: 'bank', source: 'Example Bank', group: 'bank_account', balance: 1200, snapshot_balance: 1200, ledger_balance: 900, balance_as_of: '2026-07-02' },
 { account_key: 'broker', source: 'Example Investment', group: 'investment', balance: 2400, snapshot_balance: 2400, ledger_balance: -500 },
 { account_key: 'crypto', source: 'Example Investment', group: 'investment', balance: 50, snapshot_balance: 50, ledger_balance: null },
 { account_key: 'card', source: 'Example Card', group: 'credit_card', balance: -125, snapshot_balance: -125, ledger_balance: -130 },
 { source: 'Example Pension', group: 'retirement', balance: 1000, snapshot_balance: 1000, ledger_balance: null },
 { source: 'Tracked Only', group: 'bank_account', balance: 20, snapshot_balance: null, ledger_balance: 20 },
 { source: 'Missing', group: 'bank_account', balance: null, snapshot_balance: null, ledger_balance: null },
]
const before = JSON.stringify(accounts)
const { rows, totals } = currentNetWorth(accounts)
assert.deepEqual(totals, { bank_accounts: 1220, credit_cards: -125, brokerage: 2450, retirement: 1000, total: 4545 })
assert.equal(totals.total, accounts.reduce((sum, row) => sum + (row.balance || 0), 0))
assert.equal(rows.reduce((sum, row) => sum + row.current, 0), totals.total)
assert.equal(rows.find(row => row.key === 'bank').current, 1200)
assert.equal(rows.find(row => row.key === 'bank').tracked, 900)
assert.equal(rows.find(row => row.key === 'broker').tracked, null)
assert.equal(rows.find(row => row.label === 'Tracked Only').reported, false)
assert.equal(rows.filter(row => row.label === 'Example Investment').length, 2)
assert.equal(JSON.stringify(accounts), before)
assert.equal(currentNetWorth([{ ...accounts[1], balance: 2200, snapshot_balance: 2200 }]).totals.total, 2200)
console.log('Current net worth: shared sidebar totals, fresh observations, separate ledger values, liabilities, account identity and missing balances passed.')
