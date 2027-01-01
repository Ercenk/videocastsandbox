#!/usr/bin/env bash
set -Eeuo pipefail

# A disposable Linux repository and real, limited Docker containers. Registry
# publication and public Access are fixtures, never production contacts.
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
token="$(date +%s)-$RANDOM"
work="$root/.operator-deploy-fixture-$token"
project="operator-fixture-$token"
docker_bin=$(command -v docker)
git_bin=$(command -v git)
helper=(docker run --rm --network none --read-only --memory 256m --cpus 1 --pids-limit 128)
mkdir -p "$work/source" "$work/bin" "$work/state"
cleanup() {
  code=$?
  if [[ $code != 0 ]]; then
    for log in "$work/"*.log; do [[ ! -f $log ]] || cat "$log" >&2; done
  fi
  if [[ -f $work/source/compose.yaml ]]; then
    (cd "$work/source" && "$docker_bin" compose --env-file .env -f compose.yaml -p "$project" rm --stop --force scene) >/dev/null 2>&1 || true
  fi
  "$docker_bin" volume rm "${project}_seasonal-records" >/dev/null 2>&1 || true
  "$docker_bin" network rm "${project}_default" >/dev/null 2>&1 || true
  "$docker_bin" image ls --format '{{.Repository}}:{{.Tag}}' | while read -r image; do
    case "$image" in "$project":*|ghcr.io/ercenk/videocastsandbox:sha-"$fixture_prefix"*)
      "$docker_bin" image rm "$image" >/dev/null 2>&1 || true ;;
    esac
  done
  for image in "${published_tags[@]}"; do "$docker_bin" image rm "$image" >/dev/null 2>&1 || true; done
  rm -rf -- "$work"
  exit "$code"
}
fixture_prefix=unset
published_tags=()
trap cleanup EXIT
if [[ -n ${OPERATOR_RELEASED_DEPLOY_FILE:-} ]]; then
  cp "$OPERATOR_RELEASED_DEPLOY_FILE" "$work/source/deploy.sh"
else
  git -C "$root" archive 1e124d24062a08c2aecf8466c04027505240721d deploy.sh | tar -x -C "$work/source"
fi
cp "$root/deploy.sh" "$work/new-deploy.sh"
cat > "$work/source/.gitignore" <<'EOF'
.env
EOF
cat > "$work/source/package.json" <<'EOF'
{"type":"module"}
EOF
mkdir -p "$work/source/server" "$work/source/games" "$work/source/.github/ci"
cat > "$work/source/games/registry.ts" <<'EOF'
export const slugs = ['fixture']
EOF
cat > "$work/source/server/hosted.ts" <<'EOF'
import http from 'node:http'
import fs from 'node:fs'
http.createServer((_q,r)=>r.writeHead(403).end()).listen(8080)
http.createServer((_q,r)=>r.writeHead(process.env.BAD_HEALTH === 'true' ? 503 : 204).end()).listen(8081)
// The fixture startup requires init and node-owned directory BEFORE recreation.
if (process.env.SUNDOWN_RECORDS_FILE && !fs.existsSync(process.env.SUNDOWN_RECORDS_FILE)) throw Error('Records were not initialized')
EOF
cat > "$work/source/server/records.ts" <<'EOF'
import fs from 'node:fs'
const path = process.argv[3]
try {
  const fd = fs.openSync(path, 'wx', 0o600)
  fs.writeFileSync(fd, '{"version":1,"entries":[]}'); fs.fsyncSync(fd); fs.closeSync(fd)
  console.log('Created records file.')
} catch (e) {
  if (e.code !== 'EEXIST') throw e
  console.log('Existing records file unchanged; health not checked.')
}
EOF
cat > "$work/source/server/play.ts" <<'EOF'
export function parseTurkishName(name) {
  if (name !== 'Fixture') throw Error('Invalid fixture name')
  return name
}
EOF
cat > "$work/source/.github/ci/runtime-manifest.mjs" <<'EOF'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
console.log(JSON.stringify(Object.fromEntries(['server/hosted.ts','server/records.ts','server/play.ts','games/registry.ts'].map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))))
EOF
cat > "$work/source/Dockerfile" <<'EOF'
FROM node:24-bookworm
WORKDIR /app
ARG VCS_REF
LABEL org.opencontainers.image.revision=$VCS_REF
LABEL org.opencontainers.image.source="https://github.com/Ercenk/videocastsandbox"
COPY package.json ./
COPY server ./server
COPY games ./games
USER node
CMD ["node","server/hosted.ts"]
EOF
write_image_dockerfile() {
  cat > "$work/source/Dockerfile" <<EOF
FROM $1
WORKDIR /app
ARG VCS_REF
LABEL org.opencontainers.image.revision=\$VCS_REF
LABEL org.opencontainers.image.source="https://github.com/Ercenk/videocastsandbox"
USER node
EOF
}
if [[ -n ${OPERATOR_DEPLOY_NEXT_IMAGE:-} ]]; then
  : "${OPERATOR_DEPLOY_RELEASED_IMAGE:?Supply an existing local image of the released application too}"
  "$docker_bin" image inspect "$OPERATOR_DEPLOY_NEXT_IMAGE" "$OPERATOR_DEPLOY_RELEASED_IMAGE" >/dev/null
  write_image_dockerfile "$OPERATOR_DEPLOY_RELEASED_IMAGE"
  cp "$root/.github/ci/runtime-manifest.mjs" "$work/source/.github/ci/runtime-manifest.mjs"
  echo 'REAL-IMAGE mode: existing local runtime layers; synthetic Git revisions and registry/Access fixtures remain.'
fi
cat > "$work/source/compose.yaml" <<EOF
name: $project
services:
  scene:
    image: \${SUNDOWN_IMAGE:-$project:local}
    build: .
    environment:
      SUNDOWN_HOSTNAME: fixture.example.test
      SUNDOWN_ACCESS_TEAM_DOMAIN: fixture.cloudflareaccess.com
      SUNDOWN_ACCESS_AUD: fixture
      BAD_HEALTH: "\${BAD_HEALTH:-false}"
    read_only: true
    mem_limit: 256m
    cpus: 1
    healthcheck:
      test: ["CMD","node","-e","fetch('http://127.0.0.1:8081/healthz').then(r=>process.exit(r.status===204?0:1))"]
      interval: 1s
      timeout: 1s
      retries: 2
EOF
printf 'SUNDOWN_PLAYTEST=false\n' > "$work/source/.env"
git -C "$work/source" init -q -b main
git -C "$work/source" config user.email fixture@example.test
git -C "$work/source" config user.name 'Disposable release fixture'
git -C "$work/source" add .
git -C "$work/source" commit -qm 'Synthetic released checkout; original released deploy script'
old_commit=$(git -C "$work/source" rev-parse HEAD)
(cd "$work/source" && "$docker_bin" compose build --build-arg "VCS_REF=$old_commit" >/dev/null && "$docker_bin" compose up -d --wait --wait-timeout 20)
old_id=$("$docker_bin" image inspect "$project:local" --format '{{.Id}}')
"$docker_bin" tag "$old_id" "$project:released"
git init --bare -q "$work/remote.git"
git -C "$work/source" remote add origin https://github.com/Ercenk/videocastsandbox.git
git -C "$work/source" config url."$work/remote.git".insteadOf https://github.com/Ercenk/videocastsandbox.git
git -C "$work/source" push -q origin main
cp "$work/new-deploy.sh" "$work/source/deploy.sh"
if [[ -n ${OPERATOR_DEPLOY_NEXT_IMAGE:-} ]]; then write_image_dockerfile "$OPERATOR_DEPLOY_NEXT_IMAGE"; fi
cat >> "$work/source/compose.yaml" <<'EOF'
    volumes:
      - seasonal-records:/data
volumes:
  seasonal-records:
EOF
# Insert records environment without changing any old settings.
sed -i '/BAD_HEALTH:/a\      SUNDOWN_RECORDS_FILE: /data/records.json' "$work/source/compose.yaml"
git -C "$work/source" add deploy.sh compose.yaml Dockerfile
git -C "$work/source" commit -qm 'Synthetic manual release with seasonal volume'
new_commit=$(git -C "$work/source" rev-parse HEAD)
fixture_prefix=$new_commit
git -C "$work/source" push -q origin main
(cd "$work/source" && "$docker_bin" compose build --build-arg "VCS_REF=$new_commit" >/dev/null)
"$docker_bin" tag "$project:local" "ghcr.io/ercenk/videocastsandbox:sha-$new_commit"
git -C "$work/source" reset --hard -q "$old_commit"
cat > "$work/bin/docker" <<EOF
#!/usr/bin/env bash
if [[ \$1 == pull && \$2 == ghcr.io/ercenk/videocastsandbox:sha-* ]]; then
  [[ \${FIXTURE_PULL_FAIL:-false} != true ]] || { echo 'Synthetic registry unavailable' >&2; exit 1; }
  echo 'Synthetic registry: prebuilt fixture; no registry contact.'
  exit 0
fi
if [[ \$1 == image && \$2 == inspect && \$* == *RepoDigests* ]]; then
  echo 'ghcr.io/ercenk/videocastsandbox@sha256:$(printf '%064d' 1)'
  exit 0
fi
exec "$docker_bin" "\$@"
EOF
cat > "$work/bin/curl" <<'EOF'
#!/usr/bin/env bash
[[ ${FIXTURE_ACCESS_FAIL:-false} != true ]] || { printf '200\n\n'; exit 0; }
printf '302\nhttps://fixture.cloudflareaccess.com/cdn-cgi/access/login\n'
EOF
chmod +x "$work/bin/"*
cat > "$work/bin/git" <<EOF
#!/usr/bin/env bash
if [[ \$* == 'remote get-url origin' ]]; then
  echo 'https://github.com/Ercenk/videocastsandbox.git'
  exit 0
fi
exec "$git_bin" "\$@"
EOF
chmod +x "$work/bin/git"
export PATH="$work/bin:$PATH"
export SUNDOWN_DEPLOY_STATE_DIR="$work/state" SUNDOWN_DEPLOY_WAIT_SECONDS=15
export SUNDOWN_IMAGE="$project:local"
run() { (cd "$work/source" && bash deploy.sh "$@"); }
cid() { (cd "$work/source" && docker compose ps -q scene); }

# Exact operator ordering: fetch and ff BEFORE Bash loads the new script.
(cd "$work/source"
  [[ $(git branch --show-current) == main && -z $(git status --porcelain --untracked-files=all) ]] ||
    { echo 'Upgrade stopped: expected a clean main checkout; nothing was reset.' >&2; exit 1; }
  case "$(git remote get-url origin)" in
    https://github.com/Ercenk/videocastsandbox|https://github.com/Ercenk/videocastsandbox.git|\
    git@github.com:Ercenk/videocastsandbox.git|ssh://git@github.com/Ercenk/videocastsandbox.git) ;;
    *) echo 'Upgrade stopped: unexpected origin repository.' >&2; exit 1 ;;
  esac
  git fetch --no-tags origin refs/heads/main:refs/remotes/origin/main &&
    git merge --ff-only --no-overwrite-ignore origin/main &&
    bash ./deploy.sh
) > "$work/upgrade.log" 2>&1
cat "$work/upgrade.log"
first=$(cid)
[[ $(docker inspect "$first" --format '{{.Image}}') != "$old_id" ]]
run > "$work/second.log" 2>&1
cat "$work/second.log"
[[ $(cid) == "$first" ]]
grep -q 'Already current' "$work/second.log"
echo 'PASS: upgrade starts only after initialization; second release is a verified no-op.'
for mode in access registry git; do
  case "$mode" in
    access) export FIXTURE_ACCESS_FAIL=true ;;
    registry) export FIXTURE_PULL_FAIL=true ;;
    git) printf '\n' >> "$work/source/package.json" ;;
  esac
  if run > "$work/preflight-$mode.log" 2>&1; then echo "FAIL: $mode failure returned success"; exit 1; fi
  [[ $(cid) == "$first" ]]
  grep -q 'Deployment stopped:' "$work/preflight-$mode.log"
  unset FIXTURE_ACCESS_FAIL FIXTURE_PULL_FAIL
  [[ $mode != git ]] || git -C "$work/source" restore package.json
  echo "PASS: $mode preflight failure is nonzero, with no recreation."
done

"${helper[@]}" --user node \
  --mount "type=volume,src=${project}_seasonal-records,dst=/data" "$project:local" node -e '
require("fs").writeFileSync("/data/records.json",JSON.stringify({version:1,entries:[{
game:"sila-yolu",name:"Fixture",score:5,elapsed:1000,boosted:false,finished:Date.now()}]}))'
record_bytes=$("${helper[@]}" --mount "type=volume,src=${project}_seasonal-records,dst=/data,readonly" "$project:local" node -e 'process.stdout.write(require("fs").readFileSync("/data/records.json"))')

run --rollback > "$work/rollback.log" 2>&1
cat "$work/rollback.log"
[[ $(docker inspect "$(cid)" --format '{{.Image}}') == "$old_id" ]]
docker volume inspect "${project}_seasonal-records" >/dev/null
echo 'PASS: manual rollback restores actual previous image and preserves records volume.'

if [[ -n ${OPERATOR_DEPLOY_NEXT_IMAGE:-} ]]; then
  printf 'CMD ["node","-e","setInterval(()=>{},1000)"]\n' >> "$work/source/Dockerfile"
  git -C "$work/source" add Dockerfile
else
  sed -i "s/process.env.BAD_HEALTH === 'true' ? 503 : 204/503/" "$work/source/server/hosted.ts"
  git -C "$work/source" add server/hosted.ts
fi
git -C "$work/source" commit -qm 'Synthetic unhealthy next release'
bad_commit=$(git -C "$work/source" rev-parse HEAD)
git -C "$work/source" push -q origin main
(cd "$work/source" && git fetch --no-tags origin refs/heads/main:refs/remotes/origin/main &&
  "$docker_bin" compose build --build-arg "VCS_REF=$bad_commit" >/dev/null)
"$docker_bin" tag "$project:local" "ghcr.io/ercenk/videocastsandbox:sha-$bad_commit"
published_tags+=("ghcr.io/ercenk/videocastsandbox:sha-$bad_commit")
if run > "$work/failure.log" 2>&1; then echo 'FAIL: unhealthy release returned success'; exit 1; fi
cat "$work/failure.log"
[[ $(docker inspect "$(cid)" --format '{{.Image}}') == "$old_id" ]]
docker volume inspect "${project}_seasonal-records" >/dev/null
[[ $("${helper[@]}" --mount "type=volume,src=${project}_seasonal-records,dst=/data,readonly" "$project:local" node -e 'process.stdout.write(require("fs").readFileSync("/data/records.json"))') == "$record_bytes" ]]
grep -q 'Deployment failed' "$work/failure.log"
echo 'PASS: unhealthy release returns failure and restores previous image; volume survives.'

"${helper[@]}" --user node \
  --mount "type=volume,src=${project}_seasonal-records,dst=/data" "$project:local" node -e '
require("fs").writeFileSync("/data/records.json",JSON.stringify({version:1,entries:[{
game:"sila-yolu",name:"???",score:5,elapsed:1000,boosted:false,finished:Date.now()}]}))'
before_invalid=$(cid)
if run > "$work/invalid-name.log" 2>&1; then echo 'FAIL: invalid record name returned success'; exit 1; fi
[[ $(cid) == "$before_invalid" ]]
grep -q 'Existing record name invalid' "$work/invalid-name.log"
echo 'PASS: schema-valid JSON with an invalid stored name fails before recreation.'

"${helper[@]}" --user 0 \
  --mount "type=volume,src=${project}_seasonal-records,dst=/data" \
  "$project:local" node -e "require('fs').writeFileSync('/data/records.json','corrupt-fixture',{mode:0o600});require('fs').chownSync('/data/records.json',1000,1000)"
if run > "$work/corrupt.log" 2>&1; then echo 'FAIL: corrupt records returned success'; exit 1; fi
cat "$work/corrupt.log"
! grep -q 'corrupt-fixture' "$work/corrupt.log"
[[ $(docker inspect "$(cid)" --format '{{.Image}}') == "$old_id" ]]
[[ $("${helper[@]}" --mount "type=volume,src=${project}_seasonal-records,dst=/data,readonly" "$project:local" node -e "process.stdout.write(require('fs').readFileSync('/data/records.json'))") == corrupt-fixture ]]
[[ $(find "$work/state" -name 'records-*.json' -type f -exec cat {} \;) == *corrupt-fixture* ]]
echo 'PASS: corrupt records backed up byte-for-byte outside checkout, unchanged; failure before recreation.'
