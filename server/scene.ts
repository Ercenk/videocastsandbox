import type { GameRoom, Snapshot } from '../src/protocol.ts'

export function roomClock<S extends Snapshot>(
  room: Pick<GameRoom<S>, 'snapshot' | 'expire' | 'nextDeadline' | 'abort'>,
  publish: (state: S) => void,
) {
  let timer: NodeJS.Timeout | undefined
  let stopped = false

  function broadcast(now: number) {
    if (stopped) return
    publish(room.snapshot(now))
    clearTimeout(timer)
    schedule()
  }

  function schedule() {
    if (stopped) return
    const deadline = room.nextDeadline()
    if (deadline === undefined) return
    timer = setTimeout(() => {
      const now = Date.now()
      try {
        if (now >= deadline && room.expire(now)) broadcast(now)
        else schedule()
      } catch (error) {
        if (!room.abort) throw error
        console.error('Seasonal clock failed; cancelling round.', error)
        room.abort()
        broadcast(now)
      }
    }, Math.min(deadline - Date.now(), 2_147_483_647))
  }

  schedule()
  return { broadcast, stop: () => { stopped = true; clearTimeout(timer) } }
}
