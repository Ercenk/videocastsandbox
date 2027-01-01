import type { Kind, SeasonalState, Visitor } from './seasonal.ts'

export interface PersonalMark {
  score: number; visits: number; sweets: number; last: number; arrival: number; boosts: string[]
}
interface Best { mark: PersonalMark; round: string; improved: boolean; first: boolean }
interface Series { starts: number; scores: { name: string; wins: number }[] }
export interface ProgressResult {
  best: PersonalMark; improved: boolean; first: boolean; goal: string; series: Series['scores']
}
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const natural = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
function validMark(value: unknown): value is PersonalMark {
  return object(value) && typeof value.score === 'number' && natural(value.score * 2)
    && natural(value.visits) && value.visits <= 16
    && natural(value.sweets) && value.sweets <= 57 && natural(value.last) && natural(value.arrival)
    && Array.isArray(value.boosts) && value.boosts.length <= 2 && value.boosts.every(v => typeof v === 'string')
}
function validBest(value: unknown): value is Best {
  return object(value) && validMark(value.mark) && typeof value.round === 'string'
    && typeof value.improved === 'boolean' && typeof value.first === 'boolean'
}
function validSeries(value: unknown): value is Series {
  return object(value) && natural(value.starts) && Array.isArray(value.scores) && value.scores.length <= 40
    && value.scores.every(v => object(v) && typeof v.name === 'string' && v.name.length <= 18 && natural(v.wins))
}
function mark(player: Visitor): PersonalMark {
  return { score: player.score, visits: player.visits.length, sweets: player.sweets,
    last: player.last, arrival: player.arrivedAt, boosts: [...player.boosts] }
}
function compare(kind: Kind, a: PersonalMark, b: PersonalMark) {
  if (kind === 'bayram') return b.visits - a.visits || b.sweets - a.sweets || a.last - b.last
  return b.score - a.score || (kind === 'iftar'
    ? (a.last || Infinity) - (b.last || Infinity) : a.arrival - b.arrival) || 0
}
export function nextGoal(kind: Kind, best: PersonalMark) {
  if (kind === 'bayram') return best.visits < 16 ? `${best.visits + 1} ziyaret`
    : best.sweets < 57 ? `16 ziyaret · ${best.sweets + 1} şeker` : 'Rekorunu eşitle'
  if (kind === 'sila') {
    const ceiling = best.boosts.includes('rack') ? best.boosts.includes('tea') ? 396 : 386
      : best.boosts.includes('tea') ? 346 : 338
    return best.score + 1 < ceiling ? `${best.score + 1} puan` : 'Rekorunu eşitle'
  }
  const goal = (Math.floor(best.score / 5) + 1) * 5
  // These positive-reaction schedules are exercised through the authoritative room.
  return goal <= (best.boosts.includes('stove') ? 565 : 450) ? `${goal} puan` : 'Rekorunu eşitle'
}
export function createProgress(storage: StoragePort, error: (message: string) => void) {
  let cachedKey = '', cached: ProgressResult | undefined
  function load<T>(key: string, valid: (value: unknown) => value is T): { value: T | null } | undefined {
    let raw: string | null
    try { raw = storage.getItem(key) }
    catch { error('Bu cihazda rekor kaydedilemiyor. Oyun devam ediyor; tarayıcı depolama iznini kontrol et.'); return }
    if (raw === null) return { value: null }
    let value: unknown
    try { value = JSON.parse(raw) }
    catch { error('Cihazdaki rekor geçmişi okunamadı. Oyun devam ediyor; kayıt değiştirilmedi.'); return }
    if (!valid(value)) { error('Cihazdaki rekor geçmişi okunamadı. Oyun devam ediyor; kayıt değiştirilmedi.'); return }
    return { value }
  }
  return {
    record(state: SeasonalState, self: string): ProgressResult | undefined {
      if (state.phase !== 'results' || !state.room) return
      const me = state.players.find(p => p.name === self && !p.bot)
      if (!me) return
      const round = `${state.room}:${state.starts}:${state.round}`, key = `${state.kind}:${round}:${self}`
      if (key === cachedKey) return cached
      cachedKey = key; cached = undefined
      const bestKey = `seasonal-best-v1:${state.kind}`, seriesKey = `seasonal-series-v1:${state.kind}:${state.room}`
      const savedBest = load(bestKey, validBest)
      if (!savedBest) return
      const savedSeries = load(seriesKey, validSeries)
      if (!savedSeries) return
      const current = mark(me), previous = savedBest.value
      const improved = !!previous && compare(state.kind, current, previous.mark) < 0
      const best: Best = !previous || improved ? { mark: current, round, improved, first: !previous } : previous
      const series: Series = savedSeries.value ?? { starts: 0, scores: [] }
      const humans = state.players.filter(p => !p.bot)
      if (state.starts > series.starts) {
        const ordered = [...humans].sort((a, b) => compare(state.kind, mark(a), mark(b)))
        const winner = ordered.length > 1 && compare(state.kind, mark(ordered[0]), mark(ordered[1])) < 0 ? ordered[0].name : null
        const names = new Set(humans.map(p => p.name))
        series.scores = [...humans.map(p => ({ name: p.name,
          wins: (series.scores.find(s => s.name === p.name)?.wins ?? 0) + Number(p.name === winner) })),
        ...series.scores.filter(p => !names.has(p.name))].slice(0, 40)
        series.starts = state.starts
      }
      try {
        storage.setItem(bestKey, JSON.stringify(best))
        storage.setItem(seriesKey, JSON.stringify(series))
      } catch {
        error('Bu cihazda rekor kaydedilemiyor. Oyun devam ediyor; tarayıcı depolama iznini kontrol et.')
        return
      }
      cached = { best: best.mark, improved: best.round === round && best.improved, first: best.round === round && best.first,
        goal: nextGoal(state.kind, best.mark), series: series.scores.filter(p => humans.some(h => h.name === p.name)) }
      return cached
    },
  }
}
