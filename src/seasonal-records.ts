export const listedGames = ['bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi'] as const
export const DEFAULT_LISTING = true
export type ListedGame = typeof listedGames[number]
export interface ListedResult {
  game: ListedGame
  name: string
  score: number
  sweets?: number
  elapsed: number | null
  boosted: boolean
  finished: number
}
export interface ListedRow extends ListedResult { rank: number }
export interface ListedField { total: number; rows: ListedRow[] }
export interface RecordBoards {
  available: boolean
  message?: string
  day: string
  week: string
  dayEnds: number
  weekEnds: number
  daily: { unboosted: ListedField; boosted: ListedField }
  weekly: { unboosted: ListedField; boosted: ListedField }
}
export interface RecordsPort {
  record(entries: readonly ListedResult[], now: number): boolean
  recordOwned?(entries: readonly { owner: object; result: ListedResult }[], now: number): boolean
  withdrawOwned?(owner: object, game: ListedGame, name: string, now: number): { removed: number; unmatched: boolean; available: boolean }
  view(game: ListedGame, now: number, names?: readonly string[]): RecordBoards
}
const dayLength = 86_400_000
const offset = 3 * 3_600_000
export function recordPeriods(now: number) {
  const local = new Date(now + offset)
  const day = local.toISOString().slice(0, 10)
  const midnight = Date.parse(`${day}T00:00:00Z`)
  const monday = midnight - (local.getUTCDay() + 6) % 7 * dayLength
  return { day, week: new Date(monday).toISOString().slice(0, 10),
    dayEnds: midnight + dayLength - offset, weekEnds: monday + 7 * dayLength - offset }
}
export function compareListed(a: ListedResult, b: ListedResult) {
  return b.score - a.score || (a.game === 'bayram-ziyareti' ? (b.sweets ?? 0) - (a.sweets ?? 0) : 0)
    || (a.elapsed ?? Infinity) - (b.elapsed ?? Infinity)
    || (a.game === 'sila-yolu' ? a.name.localeCompare(b.name, 'tr') : 0)
}
export function recordBoards(entries: readonly ListedResult[], game: ListedGame, now: number, names: readonly string[] = []): RecordBoards {
  const period = recordPeriods(now)
  function field(daily: boolean, boosted: boolean): ListedField {
    const best = new Map<string, ListedResult>()
    for (const entry of entries) {
      const date = recordPeriods(entry.finished)
      if (entry.game !== game || entry.boosted !== boosted || date.week !== period.week || daily && date.day !== period.day) continue
      const key = entry.name.toLocaleLowerCase('tr')
      const previous = best.get(key)
      if (!previous || compareListed(entry, previous) < 0) best.set(key, entry)
    }
    const ranked = [...best.values()].sort(compareListed).map((entry, index) => ({ ...entry, rank: index + 1 }))
    const selected = new Set<number>()
    for (let i = 0; i < Math.min(3, ranked.length); i++) selected.add(i)
    for (const name of names) {
      const i = ranked.findIndex(entry => entry.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))
      if (i >= 0) { selected.add(i); if (i > 0) selected.add(i - 1) }
    }
    return { total: ranked.length, rows: ranked.filter((_, index) => selected.has(index)) }
  }
  return { ...period, available: true,
    daily: { unboosted: field(true, false), boosted: field(true, true) },
    weekly: { unboosted: field(false, false), boosted: field(false, true) } }
}
