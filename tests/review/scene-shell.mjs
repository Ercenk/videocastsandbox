// Synthetic snapshots exercise the real shell and scene, not transport or game rules.
export async function mountSceneShell(slug, game, state, expose) {
  for (const key of ['practice-v1', 'guided-round-v1']) localStorage.setItem(`${key}:${slug}`, 'complete')
  localStorage.setItem(`listing-notice-v1:${slug}`, 'seen')
  const NativeSocket = WebSocket
  window.WebSocket = class extends EventTarget {
    static OPEN = 1
    readyState = 1
    constructor(url, protocols) {
      super()
      if (!String(url).includes('/party')) return new NativeSocket(url, protocols)
      window.reviewSocket = this
      setTimeout(() => this.deliver(state), 0)
    }
    deliver(snapshot) {
      const now = performance.now()
      if (this.previous?.round === snapshot.round && this.previous.starts === snapshot.starts) {
        snapshot.now = Math.max(snapshot.now, this.previous.now + now - this.receivedAt)
      }
      this.previous = { round: snapshot.round, starts: snapshot.starts, now: snapshot.now }
      this.receivedAt = now
      this.onmessage?.(new MessageEvent('message', { data: JSON.stringify({ ...snapshot, self: 'Sen' }) }))
    }
    send() {}
    close() { this.readyState = 3 }
  }
  const { seasonalShell } = await import('/src/seasonal-shell.ts')
  seasonalShell(game, slug, false)
  expose(snapshot => window.reviewSocket.deliver(snapshot))
}
