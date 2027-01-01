import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Export only the release harness, not private environment or product documents.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const work = join(root, `.operator-deploy-source-${process.pid}-${randomBytes(6).toString('hex')}`)
const toolImage = process.env.OPERATOR_DEPLOY_TOOL_IMAGE || 'studio-alien-sim'
const result = spawnSync('git', ['show', '1e124d24062a08c2aecf8466c04027505240721d:deploy.sh'], {
  cwd: root, encoding: 'utf8',
})
if (result.status !== 0) throw Error('Released deploy.sh is unavailable in local Git history; no rehearsal started.')
const args = [
  'run', '--rm', '--memory', '256m', '--cpus', '1',
  '--mount', `type=bind,src=${work},dst=/work`,
  '--mount', 'type=bind,src=/var/run/docker.sock,dst=/var/run/docker.sock',
  '--workdir', '/work', '--env', 'OPERATOR_RELEASED_DEPLOY_FILE=/work/released-deploy.sh',
]
for (const key of ['OPERATOR_DEPLOY_NEXT_IMAGE', 'OPERATOR_DEPLOY_RELEASED_IMAGE']) {
  if (process.env[key]) args.push('--env', `${key}=${process.env[key]}`)
}
args.push(toolImage, 'bash', '-c',
  'bash -n deploy.sh tests/operator-deploy-fixtures.sh && bash tests/operator-deploy-fixtures.sh')
try {
  mkdirSync(join(work, 'tests'), { recursive: true })
  mkdirSync(join(work, '.github', 'ci'), { recursive: true })
  writeFileSync(join(work, 'released-deploy.sh'), result.stdout)
  for (const file of ['deploy.sh', 'tests/operator-deploy-fixtures.sh', '.github/ci/runtime-manifest.mjs']) {
    copyFileSync(join(root, file), join(work, file))
  }
  const run = spawnSync('docker', args, { cwd: root, stdio: 'inherit' })
  if (run.error) throw run.error
  process.exitCode = run.status ?? 1
} finally {
  rmSync(work, { recursive: true, force: true })
}
