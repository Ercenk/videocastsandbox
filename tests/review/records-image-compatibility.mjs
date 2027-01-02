import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const old = 'ghcr.io/ercenk/videocastsandbox@sha256:33df6076ac3e1f01f424a153a42e91bf94deba92a9d6957308e39783e7483108'
const current = process.argv[2]
assert.ok(current, 'Pass a built or published candidate image as the first argument')
function command(args, input) {
  const result = spawnSync('docker', args, { input, encoding: 'utf8' })
  if (result.error || result.status !== 0) throw result.error ?? Error(result.stderr + result.stdout)
  return result.stdout.trim()
}
const context = command(['context', 'show'])
const [{ Endpoints: { docker: { Host: endpoint } } }] = JSON.parse(command(['context', 'inspect', context]))
assert.ok(endpoint.startsWith('unix://') || endpoint.startsWith('npipe:////./pipe/'),
  'This fixture requires a local Docker context; remote endpoints are not allowed')
const docker = (args, input) => command(['--context', context, ...args], input)
const volume = `games-records-fixture-${randomUUID()}`
const fixture = await readFile(new URL('./records-runtime.mjs', import.meta.url), 'utf8')
function run(image, input, args = [], count = 3, name = 'Deneme Bir') {
  return docker(['run', '--rm', '--interactive', '--read-only', '--user', 'node',
    '--mount', `type=volume,source=${volume},target=/data`,
    '--env', `RECORD_FIXTURE_COUNT=${count}`, '--env', `RECORD_FIXTURE_NAME=${name}`,
    '--entrypoint', 'node', image, '--input-type=module', '-', ...args], input)
}
const hashScript = `import{createHash}from'node:crypto';import{readFileSync}from'node:fs';
console.log(createHash('sha256').update(readFileSync('/data/records.json')).digest('hex'));`
const evidence = { synthetic: true, productionDataChecked: false, oldImage: old, currentImage: current, stages: [] }
docker(['volume', 'create', volume])
try {
  docker(['run', '--rm', '--user', '0', '--mount', `type=volume,source=${volume},target=/data`,
    '--entrypoint', 'sh', old, '-c', 'chown 1000:1000 /data'])
  run(old, `import{initializeRecords}from'/app/server/records.ts';initializeRecords('/data/records.json');`)
  run(old, fixture, ['write'])
  const original = run(old, hashScript)
  run(current, fixture, ['check'])
  assert.equal(run(current, hashScript), original)
  evidence.stages.push({ stage: '5e3f408 write → candidate read', rows: 3, hash: original })
  run(current, fixture, ['write'], 6, 'Deneme İki')
  const upgraded = run(current, hashScript)
  assert.notEqual(upgraded, original)
  run(old, fixture, ['check'], 6)
  assert.equal(run(old, hashScript), upgraded)
  evidence.stages.push({ stage: 'candidate write → 5e3f408 rollback read', rows: 6, hash: upgraded })
  run(current, fixture, ['write'], 9, 'Bayram Kaya')
  const ordinary = run(current, hashScript)
  const container = docker(['run', '--detach', '--read-only', '--user', 'node',
    '--mount', `type=volume,source=${volume},target=/data`,
    '--env', 'SUNDOWN_HOSTNAME=fixture.example.test',
    '--env', 'SUNDOWN_ACCESS_TEAM_DOMAIN=fixture.cloudflareaccess.com',
    '--env', 'SUNDOWN_ACCESS_AUD=ci-fixture', '--env', 'SUNDOWN_PLAYTEST=true',
    '--env', 'SUNDOWN_RECORDS_FILE=/data/records.json',
    '--env', 'RECORD_FIXTURE_COUNT=9', '--entrypoint', 'node', old,
    '--import', `data:text/javascript,${encodeURIComponent("Date.now=()=>Date.parse('2027-01-04T12:00:00+03:00')")}`,
    'server/hosted.ts'])
  try {
    docker(['exec', container, 'node', '--input-type=module', '-e', `
      let healthy=false;
      for(let i=0;i<30;i++){
        try{healthy=(await fetch('http://127.0.0.1:8081/healthz')).status===204}catch{}
        if(healthy)break;await new Promise(r=>setTimeout(r,200));
      }
      if(!healthy)throw Error('Legacy image failed health');
    `])
    assert.equal(run(old, hashScript), ordinary, 'legacy service startup must preserve the file')
    docker(['exec', '--interactive', container, 'node', '--input-type=module', '-', 'legacy-play'], fixture)
    assert.equal(run(old, hashScript), ordinary, 'legacy finished rounds must preserve the file')
  } finally { docker(['rm', '--force', container]) }
  run(current, fixture, ['check'], 9)
  assert.equal(run(current, hashScript), ordinary)
  evidence.stages.push({ stage: 'ordinary-name → healthy5e/all-four-play/three-finishes → candidate lists restored',
    rows: 9, hash: ordinary, legacyListsAvailable: false, candidateListsAvailable: true, fileUnchanged: true })
  evidence.oldImageId = docker(['image', 'inspect', old, '--format', '{{.Id}}'])
  evidence.currentImageId = docker(['image', 'inspect', current, '--format', '{{.Id}}'])
  console.log(JSON.stringify(evidence, null, 2))
} finally {
  docker(['volume', 'rm', volume])
}
