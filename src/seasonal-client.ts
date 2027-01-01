import type { GameClient, GameMeta, GameControls } from './protocol.ts'
import type { SeasonalState, Visitor } from './seasonal.ts'

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const node = document.createElement(tag)
  node.textContent = text
  node.className = className
  return node
}
export function button(text: string, click: () => void, className = '') {
  const node = el('button', text, className)
  node.type = 'button'
  node.onclick = click
  return node
}
export const seconds = (ms: number) => `${Math.max(0, Math.ceil(ms / 1000))} sn`
export function own(state: SeasonalState, controls?: GameControls) {
  return state.players.find(p => p.name === controls?.self()) ?? state.players.find(p => !p.bot) ?? state.players[0]
}
export function gameClient(meta: GameMeta, mount: (root: HTMLElement, controls?: GameControls) => (state: SeasonalState) => void): GameClient<SeasonalState> {
  return { meta, icon: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#227366"/><text x="32" y="46" font-size="46" text-anchor="middle" fill="#fff5cf">✦</text></svg>'),
    giftIcon: () => '', score: (s, name) => s.players.find(p => p.name === name)?.score ?? 0,
    mount(root, controls) {
      const render = mount(root, controls)
      return state => {
        render(state)
      }
    } }
}
export function setText(node: HTMLElement, text: string) { if (node.textContent !== text) node.textContent = text }
export function scoreLine(p: Visitor, kind: SeasonalState['kind']) {
  if (kind === 'bayram') return `${p.visits.length} ziyaret · ${p.sweets} şeker`
  if (kind === 'sila') return `${p.score} puan · ${p.city}`
  return `${p.score} puan · ${p.guests.length} konuk`
}
