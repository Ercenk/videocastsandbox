import type { GameHome } from '../../src/game-home.ts'
import art from './home-scene.webp'
import logo from './home-logo.webp'

export default {
  title: 'Bayram Ziyareti', goal: 'Kapı kapı gez, şekerleri topla.',
  roundSeconds: 180, language: 'tr', art, logo, colour: '#b84e75',
} satisfies GameHome
