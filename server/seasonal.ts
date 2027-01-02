import type { GameMeta, GameRoom, Entry } from '../src/protocol.ts'
import type { BotLevel, Kind, SeasonalState, Visitor } from '../src/seasonal.ts'
import { outfits, seasonalPlayer as player } from '../src/seasonal.ts'
import { InputError } from './input.ts'
import { parseSeasonalName } from './play.ts'
import type { ListedGame, ListedResult, RecordsPort } from '../src/seasonal-records.ts'

export interface Rules {
  kind: Kind
  duration: number
  bots: number
  boosts: string[]
  act(p: Visitor, a: Record<string, unknown>, elapsed: number, state: SeasonalState): void
  tick(p: Visitor, elapsed: number, previous: number, state: SeasonalState): void
  rank(a: Visitor, b: Visitor): number
}
export function integer(value: unknown, min: number, max: number) {
  if (!Number.isInteger(value) || typeof value !== 'number' || value < min || value > max) throw new InputError('Geçersiz seçim.')
  return value
}
export { player }

export function selectBotLevel(recent: readonly number[], newcomer: boolean): BotLevel {
  if (newcomer || !recent.length) return 'acemi'
  const samples = recent.slice(-3)
  const average = samples.reduce((sum, value) => sum + value, 0) / samples.length
  return average >= .75 ? 'usta' : average >= .45 ? 'orta' : 'acemi'
}

export function seasonalRoom(meta: GameMeta, rules: Rules): GameRoom<SeasonalState> {
  const state: SeasonalState = { type: 'state', kind: rules.kind, now: 0, count: 0, feed: [],
    phase: 'waiting', starts: 0, ends: 0, next: 0, resultsAt: 0, round: 1, players: [], queue: [], totals: {}, street: 0 }
  let tickAt = 0
  let records: RecordsPort | undefined
  const slug: ListedGame = rules.kind === 'bayram' ? 'bayram-ziyareti' : rules.kind === 'sila' ? 'sila-yolu' : 'iftar-sofrasi'
  const recent: number[] = []
  function metric(key: string, count = 1) { state.totals[key] = (state.totals[key] ?? 0) + count }
  function humans() { return [...state.players.filter(p => !p.bot), ...state.queue] }
  function find(name: string) { return [...state.players, ...state.queue].find(p => p.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr')) }
  function reset(p: Visitor) {
    Object.assign(p, player(p.name, p.bot), { tokens: p.tokens, finished: p.finished, freeBoosts: p.freeBoosts,
      boosts: p.reservation.boosts, spent: p.reservation.spent, freeSpent: p.reservation.freeSpent,
      outfit: p.outfit, city: p.city, family: p.family, disconnected: p.disconnected, listing: p.listing })
  }
  function eligible() { return humans().filter(p => !p.paused && (state.queue.includes(p) || p.acted || p.ready)) }
  function scheduleNext(now: number) {
    if (!eligible().some(p => !p.disconnected)) state.next = 0
    else state.next ||= now + 15_000
  }
  function begin() {
    if (!state.players.some(p => !p.bot && !p.disconnected)) { state.starts = 0; return }
    state.botLevel = selectBotLevel(recent, state.players.some(p => !p.bot && !p.finished))
    while (state.players.length < rules.bots) {
      let n = 1
      while (find(`Bilgisayar ${n}`)) n++
      state.players.push(player(`Bilgisayar ${n}`, true))
    }
    state.phase = 'playing'
    state.ends = state.starts + rules.duration
    tickAt = state.starts
    metric('starts', state.players.filter(p => !p.bot).length)
  }
  function continueRound(now: number) {
    const next = eligible()
    if (!next.some(p => !p.disconnected)) { state.next = 0; return }
    state.queue = humans().filter(p => !next.includes(p))
    state.players = next
    for (const p of next) reset(p)
    state.round++
    state.starts = now
    state.ends = state.next = state.resultsAt = state.street = 0
    state.phase = 'waiting'
    begin()
    metric('secondRounds')
  }
  function ready(now: number) {
    scheduleNext(now)
    const connected = humans().filter(p => !p.disconnected)
    if (connected.length && connected.every(p => p.ready)) continueRound(now)
  }
  function finish(now: number) {
    state.phase = 'results'
    state.resultsAt = now
    const active = state.players.filter(p => !p.bot && p.acted)
    if (active.length) {
      recent.push(Math.max(...active.map(p => rules.kind === 'bayram' ? p.visits.length / 16
        : p.score / (rules.kind === 'sila' ? 338 : 580))))
      if (recent.length > 3) recent.shift()
    }
    for (const p of state.players) {
      if (!p.bot) {
        p.paused ||= !p.acted
        p.ready = false
        p.finished++
        p.spent = p.freeSpent = 0
        if (p.finished % 3 === 0) p.freeBoosts++
        metric('finishes')
      }
    }
    state.street = state.players.reduce((sum, p) => sum + p.score, 0)
    const listed = state.players.filter(p => !p.bot && p.listing).map(p => ({
      owner: p,
      result: {
        game: slug, name: p.name, score: p.score, finished: now,
        elapsed: rules.kind === 'sila' ? p.arrivedAt : rules.kind === 'iftar' ? p.last || null : p.last,
        boosted: p.boosts.some(boost => ['ride', 'rack', 'tea', 'stove'].includes(boost)),
        ...(rules.kind === 'bayram' ? { sweets: p.sweets } : {}),
      } satisfies ListedResult,
    }))
    if (records && listed.length) {
      if (records.recordOwned) records.recordOwned(listed, now)
      else records.record(listed.map(entry => entry.result), now)
    }
    scheduleNext(now)
  }
  function abort() {
    state.phase = 'cancelled'
    state.next = 0
    for (const person of [...state.players, ...state.queue]) {
      person.paused = true
      person.ready = false
      person.tokens += person.spent + person.reservation.spent
      person.freeBoosts += person.freeSpent + person.reservation.freeSpent
      person.spent = person.freeSpent = 0
      person.boosts = []
      person.reservation = { boosts: [], spent: 0, freeSpent: 0 }
    }
  }
  function expire(now: number) {
    let changed = false
    for (const people of [state.players, state.queue]) {
      for (const p of [...people]) {
        if (p.disconnected && now >= p.disconnected) {
          people.splice(people.indexOf(p), 1)
          changed = true
        }
      }
    }
    if (state.starts && state.phase === 'waiting' && now >= state.starts) {
      begin()
      changed = true
    }
    if (state.phase === 'playing') {
      const until = Math.min(now, state.ends)
      // Advance missed server ticks too; browser frame rate never changes the rules.
      while (tickAt < until) {
        const next = Math.min(tickAt + 250, until)
        for (const p of state.players) rules.tick(p, next - state.starts, tickAt - state.starts, state)
        tickAt = next
      }
      changed = true
      if (now >= state.ends) finish(now)
    }
    if (state.phase === 'results' || state.phase === 'cancelled') {
      scheduleNext(now)
      if (state.next && now >= state.next) { continueRound(now); changed = true }
    }
    state.now = now
    return changed
  }
  return {
    setRecords: port => { records = port },
    admission: name => ({ open: state.phase === 'waiting' && humans().length < meta.capacity,
      phase: state.phase, humans: humans().length, starts: state.starts, next: state.next, queued: !!name && state.queue.some(p => p.name === name) }),
    transfer(name, destination, now) {
      const p = find(name)
      if (!p || !state.queue.includes(p)) throw new InputError('Tur sürerken oda değiştiremezsin.')
      if (destination.has(name)) throw new InputError('Bu ad kullanılıyor. Başka bir oda gerekli.')
      destination.join(name, now)
      const person = destination.participant?.(name)
      if (!person) throw new Error('Transferred seasonal participant is missing.')
      Object.assign(person, { tokens: p.tokens, freeBoosts: p.freeBoosts, finished: p.finished,
        boosts: [...p.reservation.boosts], spent: p.reservation.spent, freeSpent: p.reservation.freeSpent,
        outfit: p.outfit, city: p.city, family: p.family, listing: p.listing })
      state.queue.splice(state.queue.indexOf(p), 1)
    },
    get size() { return state.players.length },
    has: name => !!find(name),
    participant: find,
    remove(name) {
      const p = find(name)
      if (!p) return
      for (const people of [state.players, state.queue]) {
        const index = people.indexOf(p)
        if (index !== -1) people.splice(index, 1)
      }
    },
    observe: metric,
    join(name, now) {
      parseSeasonalName(name)
      if (find(name)) return
      if (!humans().length) {
        recent.length = 0
        state.botLevel = undefined
        state.players = []
        state.phase = 'waiting'
        if (state.starts) state.round++
        state.starts = state.ends = state.next = state.resultsAt = state.street = 0
      }
      if (humans().length >= meta.capacity) throw new InputError('Oda dolu.')
      if (state.phase !== 'waiting') {
        state.queue.push(player(name))
        if (state.phase === 'results') scheduleNext(now)
        return
      }
      const bot = state.players.find(p => p.bot)
      if (state.players.length >= meta.capacity && !bot) throw new InputError('Oda dolu.')
      if (bot) state.players.splice(state.players.indexOf(bot), 1)
      state.players.push(player(name))
      state.starts ||= now + 10_000
    },
    receive(_entry: Entry) { throw new InputError('Oyun düğmelerini kullanın.') },
    abort,
    connection(name, connected, now) {
      const p = find(name)
      if (p) {
        p.disconnected = connected ? 0 : now + 30_000
        if (connected && state.phase === 'waiting' && !state.starts && state.players.includes(p)) state.starts = now + 10_000
        if (state.phase === 'results' || state.phase === 'cancelled') ready(now)
      }
    },
    act(name, action, now) {
      expire(now)
      const p = find(name)
      if (!p || p.bot) throw new InputError('Önce oyuna katılın.')
      if (typeof action.kind !== 'string') throw new InputError('Geçersiz işlem.')
      const { kind } = action
      if (kind === 'listing') {
        if (typeof action.enabled !== 'boolean' || action.enabled && state.phase === 'playing' && !state.queue.includes(p)) {
          throw new InputError('Liste seçimini tur başlamadan yapabilirsin. Tur sırasında listeden çıkabilirsin.')
        }
        p.listing = action.enabled
        if (!action.enabled) {
          const result = records?.withdrawOwned?.(p, slug, p.name, now)
          let message: string
          if (!result?.available) {
            message = 'Listeden çıktın. Liste şu anda kullanılamıyor; önceki kayıtlar silinemedi. Oyuna devam edebilirsin.'
          } else {
            const removed = result.removed ? ` Bu katılıma ait ${result.removed} kayıt silindi.` : ''
            const unmatched = result.unmatched
              ? ' Aynı adla kalan doğrulanamayan eski kayıtlar silinmedi; adlar kimlik kanıtı değildir.' : ''
            message = `Listeden çıktın.${removed}${unmatched} Oyuna devam edebilirsin.`
          }
          p.notice = { item: -1, message, at: now }
        }
        return true
      }
      if (kind === 'share' || kind === 'invite' || kind === 'return') { metric(kind); return true }
      if (kind === 'pause') {
        if (state.phase !== 'results' && state.phase !== 'cancelled' && !state.queue.includes(p)) throw new InputError('Tur sonunda ara verebilirsin.')
        p.paused = true
        p.ready = false
        if (state.phase === 'results' || state.phase === 'cancelled') scheduleNext(now)
        return true
      }
      if (kind === 'again') {
        if (state.phase !== 'results' && state.phase !== 'cancelled' && !state.queue.includes(p)) throw new InputError('Tur henüz bitmedi.')
        p.paused = false
        p.ready = true
        if (state.phase === 'results' || state.phase === 'cancelled') ready(now)
        return true
      }
      if (kind === 'outfit') {
        if (!['waiting', 'results'].includes(state.phase) || typeof action.value !== 'string' || !outfits.includes(action.value)) throw new InputError('Geçersiz görünüm.')
        p.outfit = action.value
        return true
      }
      if (kind === 'boost') {
        if (!['waiting', 'results'].includes(state.phase)) throw new InputError('Deneme seçimleri yalnızca turdan önce yapılır.')
        const reservation = state.phase === 'results' ? p.reservation : p
        const item = action.item
        if (typeof item !== 'string' || !rules.boosts.includes(item) || reservation.boosts.includes(item)) throw new InputError('Bu seçim tur başına yalnızca bir kez yapılır.')
        if (p.freeBoosts > 0) { p.freeBoosts--; reservation.freeSpent++ }
        else {
          if (p.tokens < 1) throw new InputError('Deneme jetonunuz kalmadı.')
          p.tokens--; reservation.spent++
        }
        reservation.boosts.push(item)
        metric(`boost:${item}`)
        return true
      }
      if (state.queue.includes(p)) {
        if (kind === 'profile') { rules.act(p, action, 0, state); return true }
        throw new InputError('Sonraki turu bekliyorsun. Şimdilik oyunu izleyebilirsin.')
      }
      if (kind !== 'profile' && state.phase !== 'playing') throw new InputError('Tur etkin değil.')
      if (kind === 'profile' && state.phase !== 'waiting') throw new InputError('Tur başlamadan seçin.')
      rules.act(p, action, now - state.starts, state)
      if (kind !== 'profile') p.acted = true
      return true
    },
    expire,
    nextDeadline() {
      const deadlines = humans().filter(p => p.disconnected).map(p => p.disconnected)
      if (state.phase === 'waiting' && state.starts) deadlines.push(state.starts)
      if (state.phase === 'playing') deadlines.push(Math.min(tickAt + 250, state.ends))
      if (state.next) deadlines.push(state.next)
      return deadlines.length ? Math.min(...deadlines) : undefined
    },
    snapshot(now) {
      const copy = structuredClone(state)
      copy.now = now
      copy.count = copy.players.length
      if (copy.phase === 'results') copy.players.sort(rules.rank)
      if (records && state.phase !== 'playing') copy.records = records.view(slug, now, humans().map(p => p.name))
      return copy
    },
  }
}
