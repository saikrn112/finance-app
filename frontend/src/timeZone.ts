export const SYSTEM_TIME_ZONE = 'system'
const KEY = 'finance-display-time-zone'

export function resolveTimeZone(preference = getTimeZonePreference()): string {
  const zone = preference === SYSTEM_TIME_ZONE ? Intl.DateTimeFormat().resolvedOptions().timeZone : preference
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return zone } catch { return 'UTC' }
}
export function getTimeZonePreference(): string {
  try { return localStorage.getItem(KEY) || SYSTEM_TIME_ZONE } catch { return SYSTEM_TIME_ZONE }
}
export function saveTimeZonePreference(value: string) {
  try { localStorage.setItem(KEY, value) } catch { /* optional local preference */ }
}
// Persisted server datetimes without an offset are UTC. Date-only statement values
// remain calendar dates and must never move to the previous day west of UTC.
export function utcInstant(value: string): Date {
  const normalized = value.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1')
  return new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized) ? normalized : normalized + 'Z')
}
export function formatDisplayDate(value: string, preference = getTimeZonePreference()): string {
  const calendar = /^\d{4}-\d{2}-\d{2}$/.test(value)
  const timeZone = calendar ? 'UTC' : resolveTimeZone(preference)
  const date = calendar ? new Date(value + 'T12:00:00Z') : utcInstant(value)
  const year = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric' })
  return date.toLocaleDateString('en-US', { timeZone, month: 'short', day: 'numeric', ...(year.format(date) === year.format(new Date()) ? {} : { year: 'numeric' }) })
}
export function formatDisplayTimestamp(value: string, preference = getTimeZonePreference()): string {
  return utcInstant(value).toLocaleString('en-US', { timeZone: resolveTimeZone(preference), timeZoneName: 'short' })
}
