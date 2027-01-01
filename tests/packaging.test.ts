import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import test from 'node:test'
import { slugs } from '../games/registry.ts'

test('every transitive hosted runtime import is included by the image allowlist and runtime copies', () => {
  const root = resolve('.')
  const allowed = new Set(readFileSync('.dockerignore', 'utf8').split(/\r?\n/).filter(line => line.startsWith('!server/')).map(line => line.slice(1)))
  for (const file of ['games/registry.ts', 'src/protocol.ts', 'src/seasonal.ts', 'src/seasonal-records.ts']) allowed.add(file)
  for (const slug of slugs) for (const file of ['server.ts', 'shared.ts']) allowed.add(`games/${slug}/${file}`)
  const pending = ['server/hosted.ts', 'games/registry.ts', ...slugs.map(slug => `games/${slug}/server.ts`)]
  const visited = new Set<string>()
  while (pending.length) {
    const file = pending.pop()!
    if (visited.has(file)) continue
    visited.add(file)
    assert.ok(allowed.has(file), `${file} is required at runtime but absent from the image's selected files`)
    for (const match of readFileSync(resolve(root, file), 'utf8').matchAll(/(?:from\s+|import\s*)['"](\.[^'"]+)['"]/g)) {
      pending.push(relative(root, resolve(root, dirname(file), match[1])).replaceAll('\\', '/'))
    }
  }
})
