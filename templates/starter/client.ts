import type { GameClient } from '../../src/protocol.ts'
import { meta, type MeterState } from './shared.ts'
import icon from './signal.svg'
import './style.css'

export default {
  meta, icon,
  giftIcon: () => icon,
  score: (state, name) => state.scores[name],
  mount(root) {
    root.classList.add('signal')
    root.innerHTML = `<img alt="" src="${icon}"><h1>${meta.title}</h1>
      <output>0</output><meter min="0" max="10"></meter><p></p>`
    return state => {
      root.classList.toggle('lit', !!state.litUntil)
      root.querySelector('output')!.value = String(state.total)
      root.querySelector('meter')!.value = state.total % 10
      root.querySelector('p')!.textContent = `${state.count} on the team · ${Math.floor(state.total / 10)} full charges`
    }
  },
} satisfies GameClient<MeterState>
