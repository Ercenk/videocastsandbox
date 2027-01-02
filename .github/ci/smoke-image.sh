#!/usr/bin/env bash
set -euo pipefail

image=${1:?Pass the image that will be pushed}
test "$(docker image inspect "$image" --format '{{.Config.User}}')" = node
scratch=$(mktemp -d)
container=$(docker run --detach --read-only --user node \
  --memory 256m --cpus 1 --pids-limit 128 --cap-drop ALL \
  --security-opt no-new-privileges:true \
  --env SUNDOWN_HOSTNAME=fixture.example.test \
  --env SUNDOWN_ACCESS_TEAM_DOMAIN=fixture.cloudflareaccess.com \
  --env SUNDOWN_ACCESS_AUD=ci-fixture --env SUNDOWN_PLAYTEST=true "$image")
cleanup() {
  local code=$?
  if [[ $code -ne 0 ]]; then docker logs "$container" >&2 || true; fi
  docker rm --force "$container" >/dev/null
  rm -f "$scratch/config.json" "$scratch/expected.json" "$scratch/actual.json"
  rmdir "$scratch"
  exit "$code"
}
trap cleanup EXIT

healthy=false
for attempt in {1..30}; do
  if docker exec "$container" node -e "fetch('http://127.0.0.1:8081/healthz').then(r=>process.exit(r.status===204?0:1)).catch(()=>process.exit(1))"; then
    healthy=true; break
  fi
  sleep 1
done
test "$healthy" = true
docker inspect "$container" --format '{{json .HostConfig}}' > "$scratch/config.json"
node --input-type=module - "$scratch/config.json" <<'NODE'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const config = JSON.parse(readFileSync(process.argv[2]))
assert.equal(config.ReadonlyRootfs, true)
assert.equal(config.Memory, 256 * 1024 * 1024)
assert.equal(config.NanoCpus, 1e9)
assert.equal(config.PidsLimit, 128)
assert.deepEqual(config.CapDrop, ['ALL'])
assert.ok(config.SecurityOpt.includes('no-new-privileges:true'))
NODE

docker exec --interactive "$container" node --input-type=module <<'NODE'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { WebSocket } from 'ws'
import { slugs } from './games/registry.ts'
assert.equal(process.getuid(), 1000)
assert.throws(() => writeFileSync('/app/.ci-write-probe', 'probe'), { code: 'EROFS' })
assert.equal(existsSync('/app/.env'), false)
assert.equal(existsSync('/app/.git'), false)
assert.doesNotMatch(readFileSync('dist-hosted/index.html', 'utf8'), /<template\s+id="studio"/)
const assets = readdirSync('dist-hosted/assets').map(name => `/assets/${name}`)
for (const slug of slugs) assert.equal(existsSync(`games/${slug}/studio.ts`), false)
for (const path of ['/', '/play', ...assets, ...slugs.flatMap(slug => [`/${slug}`, `/${slug}/play`, `/${slug}/studio`])]) {
  const response = await fetch(`http://127.0.0.1:8080${path}`, { headers: { Host: 'fixture.example.test' } })
  assert.equal(response.status, 403, path)
  assert.equal(await response.text(), '', path)
}
assert.equal(process.env.GAME_HOST_EMAILS, undefined)
for (const [method, path] of [['GET', '/host'], ['POST', '/host/remove?target=synthetic']]) {
  const response = await fetch(`http://127.0.0.1:8080${path}`, {
    method, headers: { Host: 'fixture.example.test', Origin: 'https://fixture.example.test' },
  })
  assert.equal(response.status, 404, `Host stays off without its setting: ${method} ${path}`)
}
for (const slug of slugs) for (const mode of ['play', 'capture']) {
  const status = await new Promise((resolve, reject) => {
    const client = new WebSocket(`ws://127.0.0.1:8080/${slug}/party?${mode}`, {
      origin: 'https://fixture.example.test', headers: { Host: 'fixture.example.test' },
    })
    const timer = setTimeout(() => { reject(Error('Socket denial timeout')); client.terminate() }, 3000)
    client.once('unexpected-response', (_request, response) => {
      clearTimeout(timer); response.resume(); resolve(response.statusCode); client.terminate()
    })
    client.once('error', error => { clearTimeout(timer); reject(error) })
    client.once('open', () => { clearTimeout(timer); reject(Error('Unsigned socket opened')); client.close() })
  })
  assert.equal(status, 403, `${slug}/${mode}`)
}
console.log(`Verified ${slugs.length} games: node, read-only, health, unsigned HTTP/socket denials and disabled host 404; studio absent.`)
NODE

node .github/ci/runtime-manifest.mjs > "$scratch/expected.json"
docker exec --interactive "$container" node --input-type=module < .github/ci/runtime-manifest.mjs > "$scratch/actual.json"
diff -u "$scratch/expected.json" "$scratch/actual.json"
echo 'Runtime source hashes exactly match the checked-out application.'
