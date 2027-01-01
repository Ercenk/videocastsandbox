#!/usr/bin/env bash
set -euo pipefail
umask 077

# MANUAL only. Fetch and fast-forward BEFORE invoking this file, so an old
# shell cannot retain the released update function and skip initialization.
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
root=$(pwd -P)
changed=false
locked=false
rollback_image=
previous_id=
previous_revision=unlabelled
state=
compose=(docker compose --env-file .env -f compose.yaml)
node_run=(docker run --rm --network none --read-only --memory 256m --cpus 1
  --pids-limit 128 --security-opt no-new-privileges:true --entrypoint node)

restore() {
  [[ -n $rollback_image && -n $previous_id ]] || return 1
  [[ $(docker image inspect "$rollback_image" --format '{{.Id}}') == "$previous_id" ]] || return 1
  SUNDOWN_IMAGE="$rollback_image" "${compose[@]}" up -d --no-build --pull never \
    --force-recreate --wait --wait-timeout "$wait_seconds" scene || return 1
  local cid
  cid=$("${compose[@]}" ps -q scene) || return 1
  [[ -n $cid && $(docker inspect "$cid" --format '{{.Image}}') == "$previous_id" ]] || return 1
  [[ $(docker inspect "$cid" --format '{{.State.Health.Status}}') == healthy ]] || return 1
  docker exec "$cid" node -e \
    "fetch('http://127.0.0.1:8081/healthz').then(r=>process.exit(r.status===204?0:1)).catch(()=>process.exit(1))" || return 1
  printf 'Previous image restored. Live commit: %s. Saved records volume kept.\n' "$previous_revision"
}

fail() {
  trap - ERR INT TERM
  if [[ $changed == true ]]; then
    printf 'Deployment failed: %s\n' "$1" >&2
    if ! restore; then
      printf 'Automatic image rollback failed. Do not delete the records volume. Retry: bash ./deploy.sh --rollback\n' >&2
    fi
  else
    printf 'Deployment stopped: %s No container was recreated.\n' "$1" >&2
  fi
  exit 1
}

cleanup() {
  if [[ $locked == true ]]; then rmdir -- "$state/release.lock"; fi
}
trap cleanup EXIT
trap 'fail "A required command failed (line $LINENO). Review the preceding error; no success is claimed."' ERR
trap 'fail "The operator interrupted the release."' INT TERM

[[ $# -eq 0 || $# -eq 1 && $1 == --rollback ]] || fail 'Use bash ./deploy.sh or bash ./deploy.sh --rollback.'
(( BASH_VERSINFO[0] >= 4 )) || fail 'Bash 4 or newer is required.'
for tool in git docker curl realpath; do command -v "$tool" >/dev/null || fail "Missing required tool: $tool."; done
docker info >/dev/null || fail 'Docker is unavailable.'
docker compose version >/dev/null || fail 'Docker Compose v2 is required.'
[[ $(git branch --show-current) == main ]] || fail 'Check out main first.'
origin=$(git remote get-url origin)
case "${origin,,}" in
  https://github.com/ercenk/videocastsandbox|https://github.com/ercenk/videocastsandbox.git|\
  git@github.com:ercenk/videocastsandbox.git|ssh://git@github.com/ercenk/videocastsandbox.git) ;;
  *) fail 'Expected origin Ercenk/videocastsandbox on GitHub.' ;;
esac
[[ -z $(git status --porcelain --untracked-files=all) ]] || fail 'Resolve tracked changes and unignored files first; nothing is reset or cleaned.'
[[ -f .env ]] && git check-ignore -q .env || fail 'An existing ignored .env is required; it will not be changed.'
[[ -f compose.yaml && -f Dockerfile && -f .github/ci/runtime-manifest.mjs ]] || fail 'Release configuration or runtime manifest is missing.'
git rev-parse --verify origin/main >/dev/null || fail 'Fetch origin/main before running the new script.'
revision=$(git rev-parse HEAD)
[[ $revision == "$(git rev-parse origin/main)" ]] || fail 'Fetch and fast-forward main BEFORE invoking the new script.'
[[ $revision =~ ^[0-9a-f]{40}$ ]] || fail 'Expected a full Git commit SHA.'
wait_seconds=${SUNDOWN_DEPLOY_WAIT_SECONDS:-120}
[[ $wait_seconds =~ ^[0-9]+$ && $wait_seconds -gt 0 && $wait_seconds -le 600 ]] || fail 'Health timeout must be 1 to 600 seconds.'
"${compose[@]}" config --quiet || fail 'Compose or required environment configuration is invalid.'
cid=$("${compose[@]}" ps -q scene)
[[ -n $cid && $cid != *$'\n'* ]] || fail 'Expected exactly one existing scene container; this manual workflow upgrades an existing installation.'
previous_id=$(docker inspect "$cid" --format '{{.Image}}')
docker image inspect "$previous_id" >/dev/null || fail 'The actual running image is missing locally.'
previous_revision=$(docker image inspect "$previous_id" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}')
[[ $previous_revision =~ ^[0-9a-f]{40}$ ]] || previous_revision='unlabelled (checkout does not prove image source)'

# Parse with the running image's Node, not host packages. Never print the full
# resolved configuration: it contains private operator settings.
config=$("${compose[@]}" config --format json | "${node_run[@]}" -i "$previous_id" -e '
let input=""; for await (const chunk of process.stdin) input+=chunk;
const c=JSON.parse(input), s=c.services.scene, env=s?.environment;
const mount=s?.volumes?.find(v=>v.target==="/data");
if (!c.name || !s?.build || !s.healthcheck || !s.read_only ||
    Number(s.mem_limit)!==268435456 || Number(s.cpus)!==1 ||
    env?.SUNDOWN_RECORDS_FILE!=="/data/records.json" ||
    mount?.type!=="volume" || mount.source!=="seasonal-records" ||
    !c.volumes?.["seasonal-records"]?.name ||
    !/^[a-z0-9][a-z0-9.-]*$/.test(env.SUNDOWN_HOSTNAME) ||
    !/^[a-z0-9.-]+\.cloudflareaccess\.com$/.test(env.SUNDOWN_ACCESS_TEAM_DOMAIN) ||
    !env.SUNDOWN_ACCESS_AUD) throw Error("Expected limited, read-only local-build scene and dedicated seasonal-records volume with existing Access settings");
for (const v of [c.name,c.volumes["seasonal-records"].name,s.image,env.SUNDOWN_HOSTNAME,env.SUNDOWN_ACCESS_TEAM_DOMAIN])
  {if (typeof v!=="string" || /[\r\n]/.test(v)) throw Error("Invalid configuration"); console.log(v)}
') || fail 'Required records, Access or resource-limit configuration is missing.'
mapfile -t values <<< "$config"
project=${values[0]}
volume=${values[1]}
image=${values[2]}
hostname=${values[3]}
team=${values[4]}
[[ $project =~ ^[a-z0-9][a-z0-9_-]*$ && $volume =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]] || fail 'Unexpected Compose project or volume name.'
[[ $image != *@* && $image != ghcr.io/* ]] || fail 'This workflow builds locally; unset SUNDOWN_IMAGE digest/registry selection first without changing .env.'
state=$(realpath -m -- "${SUNDOWN_DEPLOY_STATE_DIR:-$HOME/.local/state/videocastsandbox/$project}")
case "$state/" in "$root/"*) fail 'Rollback state and record backups must be outside this checkout.' ;; esac
mkdir -p -- "$state"
[[ $(realpath -- "$state") == "$state" ]] || fail 'Rollback state must not traverse a symlink.'
chmod 700 -- "$state"
mkdir -- "$state/release.lock" || fail 'Another release is running, or its lock needs operator review.'
locked=true
printf 'Starting image: %s. Actual image commit: %s.\n' "$previous_id" "$previous_revision"

if [[ ${1:-} == --rollback ]]; then
  [[ -f $state/rollback ]] || fail 'No saved rollback exists for this Compose project.'
  mapfile -t saved < "$state/rollback"
  [[ ${#saved[@]} -eq 5 && ${saved[0]} =~ ^[a-z0-9][a-z0-9_.-]*:rollback-[a-zA-Z0-9_.-]+$ &&
    ${saved[1]} =~ ^sha256:[a-f0-9]{64}$ && ${saved[4]} == "$volume" ]] || fail 'Rollback metadata is invalid or belongs to a different volume.'
  rollback_image=${saved[0]}
  previous_id=${saved[1]}
  previous_revision=${saved[2]}
  if ! restore; then
    printf 'Deployment failed: saved previous image could not be restored and verified; records volume is kept. No success is claimed.\n' >&2
    exit 1
  fi
  printf 'Rollback successful. This is an image-only rollback; checkout and .env unchanged.\n'
  exit 0
fi

[[ $(docker inspect "$cid" --format '{{.State.Health.Status}}') == healthy ]] || fail 'Starting container is not healthy; do not designate it as a safe rollback.'
docker exec "$cid" node -e \
  "fetch('http://127.0.0.1:8081/healthz').then(r=>process.exit(r.status===204?0:1)).catch(()=>process.exit(1))" ||
  fail 'Starting image internal health did not return 204.'
published="ghcr.io/ercenk/videocastsandbox:sha-$revision"
docker pull "$published" || fail 'The public immutable CI image for this commit is unavailable; wait for green CI and publication.'
published_id=$(docker image inspect "$published" --format '{{.Id}}')
digest=$(docker image inspect "$published" --format '{{index .RepoDigests 0}}')
[[ $digest =~ ^ghcr.io/ercenk/videocastsandbox@sha256:[0-9a-f]{64}$ ]] || fail 'Published image has no immutable package digest.'
[[ $(docker image inspect "$published_id" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}') == "$revision" ]] || fail 'Published image revision does not match this checkout.'
[[ $(docker image inspect "$published_id" --format '{{index .Config.Labels "org.opencontainers.image.source"}}') == https://github.com/Ercenk/videocastsandbox ]] || fail 'Published image source label does not match this repository.'
expected=$("${node_run[@]}" -i "$published_id" --input-type=module < .github/ci/runtime-manifest.mjs) ||
  fail 'Published runtime manifest could not be read.'

if [[ $previous_revision == "$revision" ]]; then
  target_id=$previous_id
else
  stamp="$(date -u +%Y%m%dT%H%M%SZ)-$$-$RANDOM"
  rollback_image="$project:rollback-$stamp"
  docker image inspect "$rollback_image" >/dev/null 2>&1 && fail 'Unique rollback tag unexpectedly exists.'
  docker tag "$previous_id" "$rollback_image"
  printf '%s\n' "$rollback_image" "$previous_id" "$previous_revision" "$revision" "$volume" > "$state/rollback.pending"
  mv -- "$state/rollback.pending" "$state/rollback"
  printf 'Kept the actual previous image as %s. Rollback: bash ./deploy.sh --rollback\n' "$rollback_image"
  "${compose[@]}" build --build-arg "VCS_REF=$revision" scene || fail 'Local build failed; previous container is still running.'
  target_id=$(docker image inspect "$image" --format '{{.Id}}')
fi
[[ $(docker image inspect "$target_id" --format '{{.Config.User}}') == node ]] || fail 'New image must run as node.'
[[ $(docker image inspect "$target_id" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}') == "$revision" ]] || fail 'Local image lacks the exact source revision label.'
[[ $(docker image inspect "$target_id" --format '{{index .Config.Labels "org.opencontainers.image.source"}}') == https://github.com/Ercenk/videocastsandbox ]] || fail 'Local image source label does not match this repository.'
actual=$("${node_run[@]}" -i "$target_id" --input-type=module < .github/ci/runtime-manifest.mjs) || fail 'Local runtime manifest could not be read.'
[[ $actual == "$expected" ]] || fail 'Local runtime source hashes differ from the published immutable CI image.'
printf 'Runtime hashes match the published CI image: %s\n' "$digest"

# Back up only an existing regular file, before init, without changing its bytes
# or ownership. Node reads one atomic record-file version into a private file.
if docker volume inspect "$volume" >/dev/null 2>&1; then
  exists=0
  "${node_run[@]}" --mount "type=volume,src=$volume,dst=/data,readonly" "$target_id" -e '
const fs=require("node:fs"); try { if(!fs.lstatSync("/data/records.json").isFile()) throw Error("Records path is not a regular file"); }
catch(e) { if(e.code==="ENOENT") process.exit(3); throw e; }' || exists=$?
  if [[ $exists -eq 0 ]]; then
    backup="$state/records-$(date -u +%Y%m%dT%H%M%SZ)-$$-$RANDOM.json"
    "${node_run[@]}" --mount "type=volume,src=$volume,dst=/data,readonly" "$target_id" -e \
      'process.stdout.write(require("node:fs").readFileSync("/data/records.json"))' > "$backup.pending" ||
      fail 'Existing records could not be backed up; previous container is still running.'
    mv -- "$backup.pending" "$backup"
    printf 'Existing record bytes backed up privately outside the checkout. No names or data are printed.\n'
  elif [[ $exists -ne 3 ]]; then
    fail 'Existing records could not be safely inspected; nothing was initialized.'
  fi
fi
if [[ $previous_revision != "$revision" ]]; then
  "${node_run[@]}" --user 0 --mount "type=volume,src=$volume,dst=/data" "$target_id" --input-type=module -e '
import { chownSync } from "node:fs";
import { spawnSync } from "node:child_process";
chownSync("/data",1000,1000); process.setgid(1000); process.setuid(1000);
const r=spawnSync(process.execPath,["server/records.ts","init","/data/records.json"],{stdio:"inherit"});
if(r.error) throw r.error; process.exit(r.status ?? 1);' ||
    fail 'Seasonal records initialization failed; previous container is still running.'
fi
verify_records() {
  "${node_run[@]}" --mount "type=volume,src=$volume,dst=/data" "$target_id" --input-type=module -e '
import fs from "node:fs"; import { randomBytes } from "node:crypto";
if(process.getuid()!==1000) throw Error("Expected node uid");
const file="/data/records.json", before=fs.readFileSync(file);
let data; try {data=JSON.parse(before)} catch {throw Error("Records JSON invalid; private data not printed or repaired")}
if(!data || typeof data!=="object" || before.length>1048576 || data.version!==1 || !Array.isArray(data.entries) || data.entries.length>5000 ||
  Object.keys(data).some(k=>!["version","entries"].includes(k))) throw Error("Records storage is invalid; not repaired");
const parseName=data.entries.length ? (await import("./server/play.ts")).parseTurkishName : undefined;
for(const row of data.entries) {
 if(!row || typeof row!=="object" || typeof row.name!=="string" || !row.name.trim() ||
    !["sila-yolu","bayram-ziyareti","iftar-sofrasi"].includes(row.game) ||
    typeof row.score!=="number" || !Number.isSafeInteger(row.score*2) || row.score<0 || row.score>10000 ||
    !Number.isSafeInteger(row.finished) || row.finished<0 || row.finished>Date.parse("9999-12-31T20:59:59.999Z") ||
    typeof row.boosted!=="boolean" ||
    row.elapsed!==null && (!Number.isSafeInteger(row.elapsed) || row.elapsed<0 || row.elapsed>240000) ||
    Object.keys(row).some(k=>!["game","name","score","sweets","elapsed","boosted","finished"].includes(k)) ||
    (row.game==="bayram-ziyareti" ? !Number.isSafeInteger(row.sweets) || row.sweets<0 || row.sweets>200 || row.score>16 : "sweets" in row))
   throw Error("Existing record entry invalid; private data not printed or repaired");
 try { if(parseName(row.name)!==row.name) throw Error(); }
 catch { throw Error("Existing record name invalid; private data not printed or repaired"); }
}
const probe="/data/.release-probe-"+randomBytes(16).toString("hex");
try { const fd=fs.openSync(probe,"wx",0o600); fs.writeFileSync(fd,"probe"); fs.fsyncSync(fd); fs.closeSync(fd);
  if(fs.readFileSync(probe,"utf8")!=="probe") throw Error("Persistence probe failed");
  fs.renameSync(probe,probe+".renamed"); fs.unlinkSync(probe+".renamed");
} finally { for(const p of [probe,probe+".renamed"]) try {fs.unlinkSync(p)} catch(e){if(e.code!=="ENOENT") throw e} }
console.log("Records JSON readable; node can persist atomic replacements. Existing records were not overwritten.");'
}
verify_records || fail 'Records are invalid, unreadable or unwritable; initialization did not claim existing data was healthy.'

verify_access() {
  local result path mode paths sockets
  paths=$("${node_run[@]}" "$target_id" --input-type=module -e '
import fs from "node:fs"; import {slugs} from "./games/registry.ts";
for(const s of slugs) for(const suffix of ["","/play","/studio"]) console.log("/"+s+suffix);
if(fs.existsSync("dist-hosted/assets")) for(const a of fs.readdirSync("dist-hosted/assets")) console.log("/assets/"+a);
') || return 1
  for path in / /play /assets/release-probe.js /fixture-does-not-exist $paths; do
    result=$(curl --proto '=https' --silent --show-error --max-time 15 --output /dev/null \
      --write-out $'%{http_code}\n%{redirect_url}' "https://$hostname$path") || return 1
    [[ $result == $'302\nhttps://'"$team/cdn-cgi/access/"* ]] || return 1
  done
  sockets=$("${node_run[@]}" "$target_id" --input-type=module -e \
    'import {slugs} from "./games/registry.ts"; for(const s of slugs) console.log("/"+s+"/party")') || return 1
  for path in $sockets; do
    for mode in play capture; do
      result=$(curl --proto '=https' --silent --show-error --max-time 15 --http1.1 \
        -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
        -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H "Origin: https://$hostname" \
        --output /dev/null --write-out $'%{http_code}\n%{redirect_url}' "https://$hostname$path?$mode") || return 1
      [[ $result == $'302\nhttps://'"$team/cdn-cgi/access/"* ]] || return 1
    done
  done
}
verify_runtime() {
  [[ $(docker inspect "$cid" --format '{{.HostConfig.ReadonlyRootfs}} {{.HostConfig.Memory}} {{.HostConfig.NanoCpus}}') == 'true 268435456 1000000000' ]] || return 1
  docker exec -i "$cid" node --input-type=module <<'NODE'
import fs from "node:fs";
import { slugs } from "./games/registry.ts";
if(process.getuid()!==1000 || process.env.SUNDOWN_RECORDS_FILE!=="/data/records.json") throw Error("Wrong records runtime settings");
let data; try {data=JSON.parse(fs.readFileSync("/data/records.json"))} catch {throw Error("Records unavailable; private data not printed")}
if(data?.version!==1 || !Array.isArray(data.entries)) throw Error("Records unavailable");
if((await fetch("http://127.0.0.1:8081/healthz")).status!==204) throw Error("Internal health failed");
const paths=["/","/play",...slugs.flatMap(s=>["/"+s,"/"+s+"/play","/"+s+"/studio"])];
if(fs.existsSync("dist-hosted/assets")) for(const a of fs.readdirSync("dist-hosted/assets")) paths.push("/assets/"+a);
for(const path of paths) {
 const r=await fetch("http://127.0.0.1:8080"+path,{headers:{Host:process.env.SUNDOWN_HOSTNAME}});
 if(r.status!==403 || await r.text()!=="") throw Error("Unsigned origin access was not denied");
}
// Core HTTP upgrade requests also exercise the origin gate without host tools.
const {request}=await import("node:http");
for(const s of slugs) for(const mode of ["play","capture"]) await new Promise((resolve,reject)=>{
 const q=request({host:"127.0.0.1",port:8080,path:`/${s}/party?${mode}`,headers:{
   Host:process.env.SUNDOWN_HOSTNAME,Origin:`https://${process.env.SUNDOWN_HOSTNAME}`,
   Connection:"Upgrade",Upgrade:"websocket","Sec-WebSocket-Version":"13",
   "Sec-WebSocket-Key":"dGhlIHNhbXBsZSBub25jZQ=="
 }},r=>{r.resume();r.statusCode===403?resolve():reject(Error("Unsigned socket was not denied"))});
 q.setTimeout(5000,()=>q.destroy(Error("Socket denial timed out")));
 q.on("upgrade",(_r,socket)=>{socket.destroy();reject(Error("Unsigned socket upgraded"))});
 q.on("error",reject);q.end();
});
console.log("Running image: internal 204, unsigned HTTP/assets/socket denials and records mount verified.");
NODE
}
verify_access || fail 'Signed-out public HTTPS or socket requests did not reach the existing Access login gate.'
if [[ $previous_revision == "$revision" ]]; then
  [[ $(docker inspect "$cid" --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}') == "$volume" ]] ||
    fail 'Already-current image has the wrong records mount.'
  verify_runtime || fail 'Already-current runtime Access or persistence verification failed.'
  printf 'Already current and verified; no build, initialization or recreation. Live commit: %s.\n' "$revision"
  exit 0
fi

changed=true
SUNDOWN_IMAGE="$image" "${compose[@]}" up -d --no-build --pull never \
  --force-recreate --wait --wait-timeout "$wait_seconds" scene ||
  fail 'New container did not become healthy within the timeout.'
cid=$("${compose[@]}" ps -q scene)
[[ -n $cid && $(docker inspect "$cid" --format '{{.Image}}') == "$target_id" ]] ||
  fail 'Running container does not use the built and verified image.'
[[ $(docker inspect "$cid" --format '{{.State.Health.Status}}') == healthy ]] || fail 'New container is not healthy.'
[[ $(docker inspect "$cid" --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}') == "$volume" ]] ||
  fail 'Running container has the wrong records mount.'
verify_runtime || fail 'Running image Access or persistence verification failed.'
verify_records || fail 'Post-recreation records persistence verification failed.'
verify_access || fail 'Post-recreation public Access verification failed.'
changed=false
printf 'Deployment successful. Live commit: %s. Image: %s. Saved records volume kept.\n' "$revision" "$target_id"
printf 'Rooms were restarted. Reload open players. Operator still verifies signed-in play and identity policy; these probes do not prove invited-person acceptance.\n'
printf 'One-command rollback: bash ./deploy.sh --rollback\n'
