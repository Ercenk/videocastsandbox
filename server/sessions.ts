import { randomBytes } from 'node:crypto'
import type { GameAvailabilitySnapshot, GameDefinition, Message, PlayCommand, Snapshot } from '../src/protocol.ts'
import { playerQuotas, validatePlayerQuota } from '../games/registry.ts'
import { InputError } from './input.ts'
import { Playtest } from './play.ts'
import { roomClock } from './scene.ts'
import type { RecordsPort } from '../src/seasonal-records.ts'

export function playSession(game: GameDefinition, updated?: () => void) {
  const party = new Playtest(game)
  const viewers = new Set<(state: Snapshot) => void>()
  const clock = roomClock(party.room, state => {
    for (const publish of viewers) publish(state)
    updated?.()
  })
  return { party, viewers, idleAt: Date.now(), ...clock }
}

export function roomKey(value: string | null) {
  return value === null ? '' : /^[a-f0-9]{16}$/.test(value) ? value : null
}

type RoutedState = Snapshot & { room: string; privateRoom: boolean }
type Session = ReturnType<typeof playSession> & {
  key: string; slug: string; roomId: string; privateRoom: boolean; order: number
}
interface DirectoryConnection {
  slug: string
  scope: string
  id: string | null
  current: Session
  publish(state: Snapshot): void
  move(session: Session, now: number): void
  receive(data: string | null, now: number): boolean
  close(now: number): void
}

export class RoomDirectory {
  private rooms = new Map<string, Session>()
  private identities = new Map<string, Session>()
  private connections = new Set<DirectoryConnection>()
  private sequence = 0
  private registry: ReadonlyMap<string, GameDefinition>
  private limit: number
  private records: RecordsPort | undefined
  private quotas = new Map<string, number>()
  private participants = new Map<string, Map<string, Set<Playtest<Snapshot>>>>()

  constructor(registry: ReadonlyMap<string, GameDefinition>, limit?: number, records?: RecordsPort) {
    this.registry = registry
    for (const [slug, game] of registry) {
      this.quotas.set(slug, validatePlayerQuota(playerQuotas[slug] ?? game.meta.capacity, game.meta.capacity))
      this.participants.set(slug, new Map())
    }
    // One room per seasonal identity, plus one empty/default room per direct game.
    // Non-direct games (Pool) keep their singleton outside this directory.
    this.limit = limit ?? [...registry].reduce((sum, [slug, game]) =>
      sum + (game.meta.direct ? this.quotas.get(slug)! + 1 : 0), 0)
    this.records = records
  }

  get size() { return this.rooms.size }
  get roomLimit() { return this.limit }

  remove(slug: string, id: string, now: number) {
    for (const session of this.rooms.values()) {
      if (session.slug !== slug) continue
      session.party.remove(id, now)
      session.broadcast(now)
    }
    this.identities.delete(`${slug}:${id}`)
    this.participants.get(slug)?.delete(id)
  }

  availability(now = Date.now()): GameAvailabilitySnapshot {
    this.reclaim(now)
    return { games: [...this.quotas].map(([slug, quota]) => {
      const people = this.participants.get(slug)!
      for (const [id, parties] of people) {
        for (const party of parties) if (!party.self(id)) parties.delete(party)
        if (!parties.size) people.delete(id)
      }
      return { slug, quota, taken: people.size }
    }) }
  }

  private retain(slug: string, party: Playtest<Snapshot>, id: string) {
    if (!party.self(id)) return
    const people = this.participants.get(slug)!
    const parties = people.get(id) ?? new Set<Playtest<Snapshot>>()
    parties.add(party)
    people.set(id, parties)
  }

  receive(slug: string, party: Playtest<Snapshot>, id: string, command: PlayCommand, now: number) {
    if (command.type === 'join') {
      const game = this.availability(now).games.find(game => game.slug === slug)
      if (!game) throw new InputError('Oyun bulunamadı.')
      if (!this.participants.get(slug)!.has(id) && game.taken >= game.quota) {
        throw new InputError('Bu oyun şu anda dolu. Bir yer açılınca yeniden dene.', 'quota-full')
      }
    }
    const accepted = party.receiveCommand(id, command, now)
    this.retain(slug, party, id)
    return accepted
  }

  private create(slug: string, scope: string) {
    const game = this.registry.get(slug)
    if (!game?.meta.direct) throw new InputError('Oyun odası bulunamadı.')
    if (this.rooms.size >= this.limit) throw new InputError('Şu anda tüm odalar dolu. Kısa süre sonra yeniden dene.')
    if ([...this.rooms.values()].filter(session => session.slug === slug).length >= this.quotas.get(slug)! + 1) {
      throw new InputError('Bu oyunun odaları şu anda dolu. Kısa süre sonra yeniden dene.')
    }
    const roomId = scope || randomBytes(8).toString('hex')
    const key = `${slug}:${scope ? 'private' : 'shared'}:${roomId}`
    const session: Session = { ...playSession(game, () => this.refreshCaptures(slug, Date.now())),
      slug, key, roomId, privateRoom: !!scope, order: ++this.sequence }
    if (this.records) session.party.room.setRecords?.(this.records)
    if (!session.party.room.admission) { session.stop(); throw new Error('Direct games must expose room admission.') }
    this.rooms.set(key, session)
    return session
  }

  private waiting(slug: string, name?: string) {
    return [...this.rooms.values()].find(s => s.slug === slug && !s.privateRoom && s.party.room.admission!().open && (!name || !s.party.room.has(name)))
      ?? this.create(slug, '')
  }

  private move(slug: string, id: string, next: Session, now: number) {
    const old = new Set<Session>()
    for (const tab of this.connections) {
      if (tab.slug === slug && !tab.scope && tab.id === id && tab.current !== next) {
        old.add(tab.current)
        tab.move(next, now)
      }
    }
    for (const session of old) session.broadcast(now)
  }

  private capture(slug: string, current?: Session) {
    const info = current?.party.room.admission!()
    if (current && info?.humans && (info.phase === 'playing' || info.phase === 'results' && info.next)) return current
    const priority = (s: Session) => {
      const state = s.party.room.admission!()
      return state.humans ? state.phase === 'playing' ? 0 : state.phase === 'results' && state.next ? 1 : state.phase === 'waiting' ? 2 : 3 : 4
    }
    return [...this.rooms.values()].filter(s => s.slug === slug && !s.privateRoom)
      .sort((a, b) => priority(a) - priority(b) || a.order - b.order)[0] ?? this.create(slug, '')
  }

  private refreshCaptures(slug: string, now: number) {
    for (const connection of this.connections) {
      if (connection.slug !== slug || connection.scope || connection.id !== null) continue
      const next = this.capture(slug, connection.current)
      if (next !== connection.current) {
        connection.move(next, now)
        connection.publish(next.party.room.snapshot(now))
      }
    }
  }

  private reclaim(now: number) {
    for (const [key, session] of this.rooms) {
      if (session.party.room.expire(now)) session.broadcast(now)
      if (!session.viewers.size && now - session.idleAt >= 30_000) {
        session.stop()
        this.rooms.delete(key)
      }
    }
    for (const [key, session] of this.identities) {
      if (!this.rooms.has(session.key) || !session.party.self(key.slice(session.slug.length + 1))) this.identities.delete(key)
    }
  }

  connect(slug: string, scope: string, id: string | null, send: (state: Message<RoutedState>) => void, now: number) {
    if (roomKey(scope || null) === null || !this.registry.get(slug)?.meta.direct) throw new InputError('Geçersiz oda.')
    this.reclaim(now)
    const identity = `${slug}:${id}`
    const previous = !scope && id !== null ? this.identities.get(identity) : undefined
    if (scope && id === null && !this.rooms.has(`${slug}:private:${scope}`)) {
      throw new InputError('İzlenecek oda bulunamadı. Önce bir oyuncu katılmalı.')
    }
    const current = scope ? this.rooms.get(`${slug}:private:${scope}`) ?? this.create(slug, scope)
      : previous?.party.self(id!) ? previous : id === null ? this.capture(slug) : this.waiting(slug)
    const connection: DirectoryConnection = {
      slug, scope, id, current,
      publish: state => send({ ...state, room: connection.current.roomId, privateRoom: !!scope,
        ...(id !== null ? { self: connection.current.party.self(id) } : {}) }),
      move: (next, at) => {
        const old = connection.current
        if (old === next) return
        old.viewers.delete(connection.publish)
        if (id !== null) {
          old.party.detach(id, at)
          old.party.movePending(id, next.party)
        }
        if (!old.viewers.size) old.idleAt = at
        connection.current = next
        next.idleAt = 0
        if (id !== null) next.party.attach(id, at)
        next.viewers.add(connection.publish)
      },
      receive: (data, at) => {
        if (id === null) throw new InputError('İzleme ekranı salt okunurdur.')
        const assigned = !scope ? this.identities.get(identity) : undefined
        if (assigned?.party.self(id) && assigned !== connection.current) connection.move(assigned, at)
        if (connection.current.party.room.expire(at)) connection.current.broadcast(at)
        const command = connection.current.party.command(id, data, at)
        const name = connection.current.party.self(id)
        const info = connection.current.party.room.admission!(name ?? undefined)
        if (!scope && command.type === 'action' && command.action.kind === 'again' && info.queued && info.phase === 'playing') {
          const next = this.waiting(slug, name!)
          connection.current.party.transfer(id, next.party, at)
          this.move(slug, id, next, at)
          this.identities.set(identity, next)
          this.retain(slug, next.party, id)
          next.broadcast(at)
          return true
        }
        if (!scope && command.type === 'join' && !connection.current.party.self(id)) {
          const next = connection.current.party.room.admission!().open ? connection.current : this.waiting(slug)
          this.move(slug, id, next, at)
        }
        const accepted = this.receive(slug, connection.current.party, id, command, at)
        if (!scope && connection.current.party.self(id)) this.identities.set(identity, connection.current)
        if (accepted) connection.current.broadcast(at)
        return accepted
      },
      close: at => {
        if (!this.connections.delete(connection)) return
        const session = connection.current
        session.viewers.delete(connection.publish)
        if (id !== null) session.party.detach(id, at)
        if (!session.viewers.size) session.idleAt = at
        session.broadcast(at)
      },
    }
    this.connections.add(connection)
    current.idleAt = 0
    if (id !== null) current.party.attach(id, now)
    current.viewers.add(connection.publish)
    current.broadcast(now)
    return connection
  }

  stop() {
    for (const session of this.rooms.values()) session.stop()
    this.rooms.clear()
    this.identities.clear()
    this.connections.clear()
    for (const people of this.participants.values()) people.clear()
  }
}
