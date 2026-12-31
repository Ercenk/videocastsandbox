import type { GameRoom, Snapshot } from '../src/protocol.ts'

export function roomClock<S extends Snapshot>(
  room: Pick<GameRoom<S>, 'snapshot' | 'expire' | 'nextDeadline'>,
  publish: (state: S) => void,
) {
  let timer: NodeJS.Timeout | undefined

  function broadcast(now: number) {
    publish(room.snapshot(now))
    clearTimeout(timer)
    schedule()
  }

  function schedule() {
    const deadline = room.nextDeadline()
    if (deadline === undefined) return
    timer = setTimeout(() => {
      const now = Date.now()
      if (now >= deadline && room.expire(now)) broadcast(now)
      else schedule()
    }, Math.min(deadline - Date.now(), 2_147_483_647))
  }

  schedule()
  return { broadcast, stop: () => clearTimeout(timer) }
}
