import type { GameHome } from '../../src/game-home.ts'
import art from './home-scene.webp'
import logo from './home-logo.webp'

export default {
  title: 'Sıla Yolu', goal: 'Hediyeleri topla, memlekete var.',
  roundSeconds: 240, language: 'tr', art, logo, colour: '#287a79',
} satisfies GameHome
