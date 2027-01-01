import { randomBytes } from 'node:crypto'
import type { GameDefinition, Message, Snapshot } from '../src/protocol.ts'
import { InputError } from './input.ts'
import { Playtest } from './play.ts'
import { roomClock } from './scene.ts'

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

  constructor(registry: ReadonlyMap<string, GameDefinition>, limit = 96) {
    this.registry = registry
    this.limit = limit
  }

  get size() { return this.rooms.size }

  private create(slug: string, scope: string) {
    const game = this.registry.get(slug)
    if (!game?.meta.direct) throw new InputError('Oyun odası bulunamadı.')
    if (this.rooms.size >= this.limit) throw new InputError('Şu anda tüm odalar dolu. Kısa süre sonra yeniden dene.')
    const roomId = scope || randomBytes(8).toString('hex')
    const key = `${slug}:${scope ? 'private' : 'shared'}:${roomId}`
    const session: Session = { ...playSession(game, () => this.refreshCaptures(slug, Date.now())),
      slug, key, roomId, privateRoom: !!scope, order: ++this.sequence }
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
        if (id !== null) old.party.detach(id, at)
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
          next.broadcast(at)
          return true
        }
        if (!scope && command.type === 'join' && !connection.current.party.self(id)) {
          const next = connection.current.party.room.admission!().open ? connection.current : this.waiting(slug)
          this.move(slug, id, next, at)
        }
        const accepted = connection.current.party.receiveCommand(id, command, at)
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
  }
}
