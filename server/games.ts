import { slugs } from '../games/registry.ts'
import type { GameDefinition } from '../src/protocol.ts'

// Resolve only the checked-in list at startup, never a request path.
export const games = new Map<string, GameDefinition>()
for (const slug of slugs) {
  const { default: game } = await import(`../games/${slug}/server.ts`)
  games.set(slug, game)
}
