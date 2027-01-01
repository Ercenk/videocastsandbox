import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const { slugs } = await import(pathToFileURL(join(root, 'games', 'registry.ts')).href)
const files = [
  'package.json', 'src/protocol.ts', 'src/seasonal.ts',
  ...(existsSync(join(root, 'src/seasonal-records.ts')) ? ['src/seasonal-records.ts'] : []),
  'games/registry.ts',
  ...['games', 'hosted', 'input', 'play', 'scene', 'seasonal', 'seasonal-socket', 'sessions']
    .map(file => `server/${file}.ts`),
  ...(existsSync(join(root, 'server/records.ts')) ? ['server/records.ts'] : []),
  ...slugs.flatMap(slug => [`games/${slug}/server.ts`, `games/${slug}/shared.ts`]),
]
console.log(JSON.stringify(Object.fromEntries(files.sort().map(file => [
  file, createHash('sha256').update(readFileSync(join(root, file))).digest('hex'),
])), null, 2))
