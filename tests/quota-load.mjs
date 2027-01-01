// Local-only final-image harness. Mount this file at /app/tests/quota-load.mjs.
// Server in container: node tests/quota-load.mjs server --container (host defaults to loopback)
// Client: node tests/quota-load.mjs client dense|sparse [seconds=240] [port=8080] [fixturePort=8082]
// PowerShell, using the parent's FINAL image (replace IMAGE; do not build here):
// docker run --rm --name quota-load --memory 256m --memory-swap 256m --cpus 1 -p 127.0.0.1:8080:8080 -p 127.0.0.1:8082:8082 --mount "type=bind,source=$((Get-Location).Path)\tests\quota-load.mjs,target=/app/tests/quota-load.mjs,readonly" IMAGE node tests/quota-load.mjs server --container
// In another terminal: node tests\quota-load.mjs client dense 240
// Repeat with a FRESH container: node tests\quota-load.mjs client sparse 240
// Sample externally: docker stats --no-stream quota-load
// The fixture injects a local JWK, not a production Access bypass. Never publish either port publicly.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer, request } from 'node:http'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { WebSocket } from 'ws'

const host = 'quota.example.test'
const team = 'quota.cloudflareaccess.com'
const audience = 'local-quota-load'
const mode = process.argv[2]
if (mode === 'server') {
  const { createHostedServer } = await import('../server/hosted.ts')
  const keys = await generateKeyPair('RS256')
  const publicKey = await exportJWK(keys.publicKey)
  const assets = new Map()
  for (const directory of ['.', 'assets']) {
    for (const file of readdirSync(join('dist-hosted', directory), { withFileTypes: true })) {
      if (!file.isFile()) continue
      if (directory === '.' && !['index.html', 'home.html'].includes(file.name) && !file.name.endsWith('.svg')) continue
      assets.set(directory === '.' ? `/${file.name}` : `/assets/${file.name}`,
        readFileSync(join('dist-hosted', directory, file.name)))
    }
  }
  const delay = monitorEventLoopDelay({ resolution: 20 })
  delay.enable()
  const server = createHostedServer({
    ...process.env, SUNDOWN_HOSTNAME: host, SUNDOWN_ACCESS_TEAM_DOMAIN: team,
    SUNDOWN_ACCESS_AUD: audience, SUNDOWN_PLAYTEST: 'true',
  }, assets, async url => {
    assert.equal(url, `https://${team}/cdn-cgi/access/certs`)
    return Response.json({ keys: [{ ...publicKey, kid: 'fixture' }] })
  })
  const fixture = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    res.setHeader('Cache-Control', 'no-store')
    if (url.pathname === '/metrics') {
      res.setHeader('Content-Type', 'application/json')
      return res.end(JSON.stringify({ rss: process.memoryUsage().rss, cpu: process.cpuUsage(),
        eventLoopP99Ms: delay.percentile(99) / 1e6 }))
    }
    const id = url.searchParams.get('id')
    if (req.method !== 'GET' || url.pathname !== '/token' || !/^[a-z0-9-]{1,100}$/.test(id ?? '')) {
      return res.writeHead(404).end()
    }
    const token = await new SignJWT({ sub: id, email: `${id}@example.test` })
      .setProtectedHeader({ alg: 'RS256', kid: 'fixture' }).setIssuer(`https://${team}`)
      .setAudience(audience).setExpirationTime('2h').sign(keys.privateKey)
    res.end(token)
  })
  const bind = process.argv[3] === '--container' ? '0.0.0.0' : '127.0.0.1'
  server.listen(8080, bind)
  fixture.listen(8082, bind)
  await once(server, 'listening')
  console.log('Local fixture ready on 8080; token/metrics fixture on 8082. Publish BOTH to 127.0.0.1 only.')
} else if (mode === 'client') {
  const shape = process.argv[3]
  assert.ok(['dense', 'sparse'].includes(shape), 'Choose dense or sparse')
  const seconds = Number(process.argv[4] ?? 240)
  const port = Number(process.argv[5] ?? 8080), fixturePort = Number(process.argv[6] ?? 8082)
  assert.ok(Number.isInteger(seconds) && seconds >= 35 && seconds <= 900, 'Duration must be 35–900 seconds')
  for (const value of [port, fixturePort]) assert.ok(Number.isInteger(value) && value > 0 && value < 65536)
  const { playerQuotas } = await import('../games/registry.ts')
  const { homes } = await import('../games/bayram-ziyareti/shared.ts')
  const sockets = new Set()
  const people = []
  let frames = 0, actions = 0
  const failures = []
  function http(path, token, targetPort = port) {
    return new Promise((resolve, reject) => {
      const req = request({ hostname: '127.0.0.1', port: targetPort, path,
        headers: { Host: host, ...(token ? { 'Cf-Access-Jwt-Assertion': token } : {}) } }, res => {
        let body = ''
        res.on('data', chunk => { body += chunk })
        res.on('end', () => res.statusCode === 200 ? resolve(body) : reject(new Error(`HTTP ${res.statusCode}: ${path}`)))
      })
      req.setTimeout(15_000, () => req.destroy(new Error('Local HTTP timeout')))
      req.on('error', reject).end()
    })
  }
  const token = id => http(`/token?id=${id}`, undefined, fixturePort)
  async function connect(slug, id, scope = '', capture = false) {
    const access = await token(id)
    const query = `${capture ? 'capture' : 'play'}${scope ? `&room=${scope}` : ''}`
    const socket = new WebSocket(`ws://127.0.0.1:${port}/${slug}/party?${query}`, {
      origin: `https://${host}`, headers: { Host: host, 'Cf-Access-Jwt-Assertion': access },
    })
    sockets.add(socket)
    const person = { slug, id, scope, access, socket, state: undefined, errors: [], sent: 0, lane: 0 }
    socket.on('message', data => {
      frames++
      const packet = JSON.parse(data.toString())
      if (packet.type === 'state') person.state = packet
      else person.errors.push(packet)
    })
    socket.on('error', error => failures.push(error.message))
    await wait(() => person.state || person.errors.length, `${slug} connection`)
    return person
  }
  async function wait(predicate, label, timeout = 15_000) {
    const until = Date.now() + timeout
    while (!predicate()) {
      if (Date.now() >= until) throw new Error(`Timeout: ${label}`)
      await new Promise(resolve => setTimeout(resolve, 20))
    }
  }
  function send(person, command) {
    assert.equal(person.socket.readyState, WebSocket.OPEN)
    person.socket.send(JSON.stringify(command))
  }
  let timer
  try {
    const readToken = await token('reader')
    const availability = async () => JSON.parse(await http('/availability', readToken))
    assert.ok((await availability()).games.every(game => game.taken === 0), 'Use a FRESH container for each run')
    // Sparse: preserve three empty shared capture rooms and put every seasonal human in a distinct private room.
    for (const slug of Object.keys(playerQuotas)) if (slug !== 'pool') await connect(slug, `capture-${slug}`, '', true)
    const jobs = []
    for (const [slug, quota] of Object.entries(playerQuotas)) {
      for (let i = 0; i < quota; i++) jobs.push({ slug, i })
    }
    // Bounded parallel ramp keeps dense public rooms inside their ten-second lobby.
    for (let start = 0; start < jobs.length; start += 20) {
      await Promise.all(jobs.slice(start, start + 20).map(async ({ slug, i }) => {
        const scope = shape === 'sparse' && slug !== 'pool' ? (i + 1).toString(16).padStart(16, '0') : ''
        const person = await connect(slug, `${slug}-${i}`, scope)
        person.name = slug === 'pool' ? `guest_${i}` : `Kişi ${i}`
        send(person, { type: 'join', name: person.name, text: slug === 'pool' ? 'join' : 'katıl' })
        await wait(() => person.state?.self === person.name || person.errors.length, `${slug} join`)
        assert.equal(person.errors.length, 0, JSON.stringify(person.errors))
        people.push(person)
      }))
    }
    const full = await availability()
    for (const game of full.games) assert.equal(game.taken, game.quota)
    assert.equal(full.games.reduce((sum, game) => sum + game.taken, 0), 260)
    const seasonalRooms = new Set(people.filter(person => person.slug !== 'pool').map(person => `${person.slug}:${person.state.room}`))
    if (shape === 'sparse') assert.equal(seasonalRooms.size, 180)
    else assert.ok(seasonalRooms.size <= 13, `Dense ramp took too long: ${seasonalRooms.size} rooms`)
    for (const slug of Object.keys(playerQuotas)) {
      const extra = await connect(slug, `extra-${slug}`)
      send(extra, { type: 'join', name: slug === 'pool' ? 'extra_guest' : 'Fazla', text: slug === 'pool' ? 'join' : 'katıl' })
      await wait(() => extra.errors.length, 'quota refusal')
      assert.equal(extra.errors[0].code, 'quota-full')
      extra.socket.close()
    }
    const reserved = people.find(person => person.slug === 'pool')
    const close = once(reserved.socket, 'close')
    reserved.socket.close()
    await close
    timer = setInterval(() => {
      for (const person of people) {
        if (person.socket.readyState !== WebSocket.OPEN) continue
        const state = person.state
        if (person.slug === 'pool') {
          send(person, { type: 'gift', coins: person.sent++ === 0 ? 100 : 3, streakId: randomUUID() })
          actions++
          continue
        }
        const me = state.players.find(player => player.name === person.name)
        if (!me) continue
        if (state.phase === 'results' || state.phase === 'cancelled') {
          if (!me.ready) send(person, { type: 'action', action: { kind: 'again' } })
          continue
        }
        if (state.phase !== 'playing') continue
        const elapsed = state.now - state.starts
        let action
        if (person.slug === 'sila-yolu' && !me.arrivedAt) {
          action = { kind: 'lane', lane: me.lane === 1 ? 0 : 1 }
        } else if (person.slug === 'iftar-sofrasi') {
          const pot = me.stoves[0]
          if (pot && elapsed >= pot.ready) action = { kind: 'serve', stove: 0 }
          else if (!pot && elapsed < 140_000) action = { kind: 'cook', stove: 0, dish: 0 }
        } else if (person.slug === 'bayram-ziyareti') {
          if (me.home === -1) {
            const home = homes.find(home => !me.visits.includes(home.id) && home.opensAt <= elapsed)
            if (home) action = { kind: 'visit', home: home.id }
          } else if (elapsed >= me.walkingUntil) {
            if (!me.gestures.length) action = { kind: 'greet', gesture: 'down' }
            else if (me.gestures.length === 1 && elapsed >= me.seen[0] + 4_000) action = { kind: 'greet', gesture: 'up' }
            else if (me.gestures.length === 2 && elapsed >= me.greetingUntil) action = { kind: 'complete' }
          }
        }
        if (action) { send(person, { type: 'action', action }); actions++ }
      }
    }, 4_000)
    const before = JSON.parse(await http('/metrics', undefined, fixturePort))
    console.log(JSON.stringify({ phase: 'full', shape, availability: full, seasonalRooms: seasonalRooms.size, before }))
    await new Promise(resolve => setTimeout(resolve, seconds * 1000))
    clearInterval(timer)
    assert.equal((await availability()).games.find(game => game.slug === 'pool').taken, 80, 'Pool remains reserved past 30s')
    const restored = await connect('pool', reserved.id)
    assert.equal(restored.state.self, reserved.name)
    for (const slug of ['bayram-ziyareti', 'iftar-sofrasi', 'sila-yolu']) {
      assert.ok(people.filter(person => person.slug === slug).every(person =>
        person.state.players.some(player => player.name === person.name && player.acted)), `${slug}: real human actions processed`)
    }
    for (const person of people) assert.deepEqual(person.errors, [], `${person.slug}: action errors`)
    assert.deepEqual(failures, [])
    const after = JSON.parse(await http('/metrics', undefined, fixturePort))
    const cpuSeconds = (after.cpu.user + after.cpu.system - before.cpu.user - before.cpu.system) / 1e6
    console.log(JSON.stringify({ phase: 'complete', shape, seconds, frames, actions,
      cpuSeconds, averageCpuPercent: cpuSeconds / seconds * 100, after, availability: await availability() }))
  } finally {
    clearInterval(timer)
    for (const socket of sockets) socket.terminate()
  }
} else {
  throw new Error('Use server or client dense|sparse. Fixture is LOCAL ONLY; never expose its ports publicly.')
}
