import { createIcons, Crown, MessageCircle } from 'lucide'
import type { GameClient } from '../../src/protocol.ts'
import { meta, type Party } from './shared.ts'
import { createStage } from './stage.ts'
import { toggleSound } from './sound.ts'
import icon from './sun.svg'
import gifts from './gifts.svg?no-inline'

export default {
  meta, icon, toggleSound,
  giftIcon: index => `${gifts}#gift${index}`,
  score: (state, name) => state.guests.find(g => g.name === name)?.coins ?? 0,
  mount(root) {
    root.innerHTML = `
      <canvas id="venue" width="1080" height="1920"></canvas>
      <div id="wall">
        <h2><i data-lucide="crown"></i>VIP Table Hosts</h2>
        <ol></ol>
      </div>
      <canvas id="people" width="1080" height="1920"></canvas>
      <div id="names"></div>
      <div id="booth"><span></span><strong></strong><span></span></div>
      <div id="invitation"><i data-lucide="message-circle"></i> Comment to join</div>
      <div id="fx"></div>`
    createIcons({ icons: { Crown, MessageCircle }, root })
    return createStage()
  },
} satisfies GameClient<Party>
