import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const storage = new Map()
globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }
const source = readFileSync(new URL('../src/timeZone.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
const { utcInstant, formatDisplayDate, formatDisplayTimestamp, resolveTimeZone, getTimeZonePreference, saveTimeZonePreference } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
assert.equal(getTimeZonePreference(), 'system')
assert.equal(resolveTimeZone('system'), Intl.DateTimeFormat().resolvedOptions().timeZone)
assert.equal(utcInstant('2026-11-27T03:57:10.442013').toISOString(), '2026-11-27T03:57:10.442Z')
assert.match(formatDisplayDate('2026-11-27T03:57:10Z', 'America/Los_Angeles'), /Nov 26/)
assert.match(formatDisplayDate('2026-11-27T03:57:10Z', 'UTC'), /Nov 27/)
assert.match(formatDisplayDate('2026-11-27', 'America/Los_Angeles'), /Nov 27/)
assert.match(formatDisplayTimestamp('2026-11-27T03:57:10Z', 'America/Los_Angeles'), /PST/)
assert.match(formatDisplayTimestamp('2026-07-02T03:00:00Z', 'America/Los_Angeles'), /PDT/)
saveTimeZonePreference('UTC')
assert.equal(getTimeZonePreference(), 'UTC')
assert.equal(resolveTimeZone('invalid/timezone'), 'UTC')
console.log('Timezone: system default, UTC rollover, naive UTC instants, date-only preservation, PST/PDT and preference persistence passed.')
