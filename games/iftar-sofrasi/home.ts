import type { GameHome } from '../../src/game-home.ts'
import art from './home-scene.webp'
import logo from './home-logo.webp'

export default {
  title: 'İftar Sofrası', goal: 'Yemekleri yetiştir, komşuları ağırla.',
  roundSeconds: 180, language: 'tr', art, logo, colour: '#71445d',
} satisfies GameHome
