import type { GameMeta } from '../../src/protocol.ts'
import type { Visitor } from '../../src/seasonal.ts'

export function compareStanding(a: Visitor, b: Visitor) {
  return b.score - a.score || (a.last || Infinity) - (b.last || Infinity)
}
export const meta: GameMeta = { direct: true, title: 'İftar Sofrası', brand: 'Aynı sokakta, aynı sofrada',
  capacity: 12, join: { word: 'katıl', title: 'Sofrada yerin hazır', button: 'Sokağa katıl', chat: 'Sokak' }, gifts: [] }
export const dishes = [
  { name: 'Mercimek çorbası', course: 0, seconds: 10, points: 10, icon: '🥣' },
  { name: 'Ezogelin çorbası', course: 0, seconds: 10, points: 10, icon: '🥣' },
  { name: 'Pilav', course: 1, seconds: 15, points: 15, icon: '🍚' },
  { name: 'Zeytinyağlı dolma', course: 1, seconds: 15, points: 15, icon: '🫑' },
  { name: 'Güllaç', course: 2, seconds: 20, points: 20, icon: '🍨' },
  { name: 'Baklava', course: 2, seconds: 20, points: 20, icon: '🍯' },
  { name: 'Güveç', course: 3, seconds: 30, points: 30, icon: '🍲' },
  { name: 'Karnıyarık', course: 3, seconds: 30, points: 30, icon: '🍆' },
]
export const guests = [
  'Emine', 'Hasan', 'Elif', 'Cem', 'Zeynep', 'Orhan', 'Aylin', 'Mert', 'Sevgi', 'Kemal',
].map((name, i) => ({ name, at: 35_000 + i * 14_000, until: Math.min(180_000, 55_000 + i * 14_000), favourite: i % 8 }))
