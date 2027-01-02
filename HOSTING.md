# Release and operate the private games

[Local setup](README.md) · [Routes and isolation](docs/architecture.md#routes-and-modes) ·
[First deployment](#first-deployment-on-alien) · [Updates](#update-an-existing-checkout) ·
[Invite testers](#run-a-pool-playtest) · [Rollback](#rollback) · [Troubleshooting](#troubleshooting)

`https://games.ercenk.com/` is the selected private game hostname with optional
invitation-only playtests. **Origin migration is applied; unapproved-account denial
remains unverified**:
on December 31, 2026 the authorized origin cutover selected `games.ercenk.com`
using the identical running image. The former hostname is retired, not a fallback.
Internal health, trusted
origin TLS and signed-out Access redirects passed. The coordinator observed
authenticated scene rendering, fresh capture socket state, tester-page access
and legacy redirects on the new host. Active/multi-person gameplay remains
separate operator acceptance; it was not exercised during this migration.
See [hostname migration](#hostname-only-migration) and
[#13](https://github.com/Ercenk/videocastsandbox/issues/13).
**Komodo owns releases.** The deployment operator manages the `games` stack;
never run `deploy.sh`. These instructions do not provision DNS, Access, Tunnel
or Traefik. The [pinned Start here issue](https://github.com/Ercenk/videocastsandbox/issues/20)
records the operator-reported live revision and current release status. A green
CI image is publication, not independent host verification or deployment.
The broadcast PC renders the selected game in a browser. The container serves `dist-hosted`
and an isolated in-memory room per game from a **single Node process**. It contains neither the
Vite server nor the rehearsal command handlers. There is no live TikTok integration,
money, or real gifting.

| Audience | Browser URL | Same-origin socket |
| --- | --- | --- |
| Broadcast / observers | `https://games.ercenk.com/pool` | `wss://games.ercenk.com/pool/party?capture` (read-only) |
| Approved testers | `https://games.ercenk.com/pool/play` | `wss://games.ercenk.com/pool/party?play` (opt-in only) |

These examples use Pool. Each entry in
`games/registry.ts` gets `/<slug>`, `/<slug>/play` and `/<slug>/party` with the
same `?capture` / `?play` split. Unknown games have no room. After Access checks,
authenticated `/` serves the illustrated game home page. `/play` still redirects
to the first registered game's `/play` (currently
`/pool/play`) with HTTP 302 and the original query. The unscoped hosted `/party`
socket is not accepted. Keep `/<slug>/studio` on loopback only.

## Publish another game

Follow the [authoring steps](docs/authoring.md), preview the new local studio
and capture, and run both builds and the tests. Publish its folder and the one
registry entry together on `main` after review. CI builds one image containing
all browser assets and registered Node modules; the operator releases it through
Komodo. No per-game hostname,
environment file, network, service or router is required. Do not register the
starter itself for production. Keep the existing `SUNDOWN_*` settings.

All games share one Access policy and one playtest flag. State, handles, burst
limits, timers, streak IDs, scores and viewers are separate **per game**. A tester
can choose a different alias in each. A service restart loses every room.
Schedule releases between sessions and reload open browser windows afterward.

## Seasonal release verification

The owner authorized the January 1, 2027 protected seasonal release after prompt
joining and voluntary automatic next rounds worked, accepting that recreation
resets Pool and every seasonal room. This does not authorize anonymous public
play, changes to the playtest flag or changes to Access, DNS or Tunnel.
Deployment evidence and the actual commit/image belong in
[#12](https://github.com/Ercenk/videocastsandbox/issues/12).

The release was checked from a clean export excluding unpublished product
source documents: 134 unit/transport tests and both typed builds passed. The
existing Pool browser regressions and nine-size seasonal checks passed, as did
two consecutive unaccelerated rounds per game with two independent scripted
profiles on the restarted local preview. These are not invited-person or
real-phone acceptance.

A local network-isolated container with the same release runtime and the
production 256 MiB / one-CPU limits measured 42.16 MiB peak / 0.12% CPU at idle,
and 50.93 MiB peak / 2.17% CPU with twelve active rooms and twenty-four synthetic
human connections plus their normal computer fields. The samples lasted eight
and twenty seconds respectively; they are bounded resource checks, not a
live-host load test or a capacity guarantee.

Before recreation, confirm there is no active play; a connection count alone
cannot distinguish observers from players. Record the healthy running commit
and image digest as the rollback target. After Komodo finishes, verify that
the running image matches the chosen digest, the container is healthy and its
internal probe returns 204. Signed-out
capture, play, assets and socket-upgrade requests for all four games must
encounter Access, never game content. The operator separately checks signed-in
flows. Do not mark real-phone, real-player or cultural/legal acceptance complete
from these automated checks.

## Operator setup

### Seasonal record volume · next local-only version

The heading is retained for existing links. The dedicated records volume is
already part of the operator-confirmed `5e3f408` release. An image-only update
uses that same volume: no initialization, replacement or schema migration is
required. Never overwrite an existing records file.

Listing defaults on after a visible pre-round notice with one-tap off; the device
remembers the choice. Returning aliases see the notice once before listing too.
The list screen removes only exact entries proven to belong to the connected
participant. Ownership receipts are transient, not stored identifiers. Restart,
room transfer or backup restoration may leave older entries that cannot be
authenticated by name alone; the UI explains this. The explicit operator command
below is separate, operator-authorized name removal. Review, an explicit
commit/push go-ahead and green CI are still required. Komodo's deployment
operator runs the release, not the game development agent.

The records work is tracked in
[#14](https://github.com/Ercenk/videocastsandbox/issues/14).
Do not recreate live rooms until release timing is approved.
The Compose definition uses the `seasonal-records` named volume at
`/data` and `SUNDOWN_RECORDS_FILE=/data/records.json`; the root filesystem remains
read-only. It does not change Access, the playtest flag or other environment
values. One process writes atomic replacements; do not scale replicas.

The repository Compose file accepts `SUNDOWN_IMAGE`, falling back to
`sundown-rooftop:local` for local builds. Komodo's second file,
`compose.image.yaml`, selects the production image instead; leave `.env`
unchanged for an image-only release. Do not build or retag on the host.
Image rollback selects the previous verified digest and preserves the dedicated
volume; never use a volume-deleting teardown. Release ownership and timing
must be confirmed before any host update, restart or recreate.

Only for a genuinely new installation with no existing records volume, the
deployment operator can initialize the confirmed volume before starting the
service. Do not run this as a routine update step. The helper changes directory
ownership, drops to node and never overwrites an existing file, even corrupt
data. An existing file is reported as unchanged, not as healthy.
Use the verified image digest and the actual volume selected in the stack;
the variables below are temporary shell values, not changes to `.env`.

```sh
docker run --rm --network none --read-only --user 0 \
  --mount "type=volume,src=${RECORDS_VOLUME:?Select the actual records volume},dst=/data" \
  --entrypoint node "${RELEASE_IMAGE:?Select the verified image digest}" \
  --input-type=module -e 'import { chownSync } from "node:fs";
    import { spawnSync } from "node:child_process";
    chownSync("/data",1000,1000); process.setgid(1000); process.setuid(1000);
    const r=spawnSync(process.execPath,["server/records.ts","init","/data/records.json"],{stdio:"inherit"});
    if(r.error) throw r.error; process.exit(r.status ?? 1);'
```

Storage is at most 1 MiB and 5,000 daily best rows. Only disclosed, enabled
finished human results are written. The current Türkiye week is retained;
Monday midnight clears obsolete entries even with no active rooms. Missing,
invalid, full or unwritable files never stop games, but the list explicitly
says unavailable. Repair or restore the file deliberately; do not delete it
to hide an error. Logs report only a generic storage failure, not result names.

Recurring backups are still pending; there is no automatic backup or recovery
promise. For an explicit private backup, save a complete atomic file outside
this public checkout. Confirm the file exists first; do not create an empty
backup or initialize another volume to conceal missing data.
Never attach a backup to an issue or commit it:

```sh
docker run --rm --network none --read-only \
  --mount "type=volume,src=${RECORDS_VOLUME:?Select the actual records volume},dst=/data,readonly" \
  "${RELEASE_IMAGE:?Select the verified image digest}" node -e \
  "process.stdout.write(require('fs').readFileSync('/data/records.json'))" \
  > /absolute/private-backup/records.json
```

Backups contain chosen names, so keep them private and delete them when their
week is no longer eligible. Restore only a valid version-1 backup of the current
week while the service is stopped, preserving runtime-user ownership. Never
copy over the file while an operator deletion or another writer is active.
Image-only rollback leaves this volume intact. `5e3f408` uses the same version-1
format but its obsolete name validator can reject ordinary saved names.
After rollback, top lists may be unavailable and new results may not be saved
until the newer version is restored. Saved entries are kept; never delete or
edit the file to fix this. Older releases without top lists ignore it.
Do not use `docker compose down -v` or remove the volume during rollback.

To remove all current entries for one chosen name in one game, wait for a quiet
moment, stop the service, and run the following using the compatible next image.
This restart clears in-memory rooms, so coordinate it like a deployment:

Stop the service through Komodo first, then run the compatible helper:

```sh
docker run --rm --network none --read-only \
  --mount "type=volume,src=${RECORDS_VOLUME:?Select the actual records volume},dst=/data" \
  "${RELEASE_IMAGE:?Select the verified image digest}" node server/records.ts remove \
  /data/records.json sila-yolu 'Chosen name'
```

Start the same image through Komodo afterward. The optional host page's
**Remove** only frees a participant's place; it does not delete saved results.

An operator removal is not a permanent identity ban: names are unverified and
a later opted-in finished round can appear again. Offensive-name validation
applies before admission only. Saved names are validated structurally, so later
word-list changes never make existing records unreadable. Opting out during play
prevents that finish from being listed; opting out after results prevents future
results, not a silent retroactive deletion.

1. In Cloudflare Zero Trust, create a **self-hosted Access application** for
   `games.ercenk.com` with the path **empty**, covering the whole hostname. Create an
   **Allow** policy using **Emails** with the exact operator and invited tester email
   addresses. Enable a trusted identity provider or Cloudflare One-time PIN so each
   person signs in separately. Do not allow everyone, shared logins, service tokens or
   bypass paths (including assets, WebSocket upgrades or health checks). Use the default
   RS256 signing. Record the application **AUD** tag and the team domain, not a login token.
   All approved people can view capture and, when enabled, play. The optional
   host allowlist below is separate; no hosted studio exists.
   Choose a short application session duration.
2. Confirm Traefik on alien uses Docker network `frontend`, entry point `websecure` and
   resolver `cf` with DNS challenge permissions to issue a certificate for `games.ercenk.com`.
   The Compose router matches only ``Host(`games.ercenk.com`)`` across **all paths**.
   Traefik must preserve the Host header, Access assertion and WebSocket upgrade.
3. On the operator-managed Cloudflare Tunnel, route the public hostname `games.ercenk.com`
   (no path) to **`https://traefik:443`**. Set **HTTP Host Header** and **Origin Server Name**
   (TLS SNI/certificate name) both to **`games.ercenk.com`**. Keep TLS verification **on**
   (`No TLS Verify` off). The connector must resolve and reach Traefik. Ensure Cloudflare
   WebSockets are enabled. Do not route directly to the container or expose a host port.

Cloudflare Access remains the sign-in boundary. Authentik is planned only as an
additional Access login method; it is not implemented by this app release and
requires a separate operator configuration change. The app continues validating
Access assertions, with no new accounts or bypass of the protected hostname.

The Node origin independently validates `Cf-Access-Jwt-Assertion` on every HTTP request and
WebSocket handshake using `jose`, the configured issuer, application audience, expiry and
RS256 signature. Allow outbound HTTPS to `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`
for [Cloudflare's rotating public keys](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/).
Missing or invalid assertions and unavailable required keys fail closed. Play also
requires a nonblank signed `sub` and `email` at page load and socket upgrade. Sockets
close at assertion expiry; capture closes on client data. Renew Access and reload to
reconnect. Changing an Access policy alone does not end an already upgraded socket;
stop the service to disconnect everyone immediately.

## First deployment on alien

The deployment operator creates the Komodo `games` stack with the reviewed
base [compose.yaml](compose.yaml), the image-only `compose.image.yaml`
override and private environment configuration. Keep build, auto-update and
webhooks off. Do not replace an existing base file or environment during an
image-only update.

For a new installation only, configure the ignored `.env` using
[.env.example](.env.example).
Keep `SUNDOWN_HOSTNAME=games.ercenk.com`. Set
`SUNDOWN_ACCESS_TEAM_DOMAIN` to the lowercase team domain ending in `.cloudflareaccess.com`
(no scheme or path), and `SUNDOWN_ACCESS_AUD` to this application's AUD tag. All three
values are required. No Cloudflare credentials, session cookies or private keys are needed.
Do not commit `.env`. If changing hostname, update Access, DNS, Tunnel Host and TLS name together.
Existing installs keep the `SUNDOWN_*` names and the `scene` service in
[compose.yaml](compose.yaml). Do not replace an existing `.env` with the example.

Leave `SUNDOWN_PLAYTEST=false` for capture only. **Only** `SUNDOWN_PLAYTEST=true`
enables play for all registered games. Environment or base-Compose changes
require a separate reviewed configuration step by the deployment operator,
followed by a Komodo deployment; restarting alone does not apply them.

The service runs as `node` with a read-only filesystem, no Linux capabilities, and no
published ports. Traefik uses container port `8080`. The internal probe runs only on the
container's own `127.0.0.1:8081`; it checks process readiness, not external Access availability.

### Optional private host page

`/host` is linked from nowhere public. It is off unless `GAME_HOST_EMAILS` has
an allowlist; unset or empty returns `404`, including on this image with the
existing production Compose and `.env`. Other signed-in people also get `404`.
The setting name, without addresses, is:

```dotenv
GAME_HOST_EMAILS=
```

Enabling it later requires **both** the optional empty-default environment
mapping in the repository Compose file and a private allowlist value in the
operator's environment. This is a separate configuration change, not part of
the image-only release. Never put addresses in this repository or issues.
Alien deployments enables it through a reviewed configuration update:

1. Confirm the reviewed image contains the host feature and preserves the records volume.
2. Add the repository's optional `GAME_HOST_EMAILS` mapping to the stack's base Compose configuration.
3. Set `GAME_HOST_EMAILS` privately in the operator environment. Publish only the setting name, never its value.
4. Save the configuration and deploy through Komodo. A restart alone does not apply a changed environment.
5. Verify an allowlisted Access sign-in can open `/host`; signed-out, non-host and missing/forged claims still fail.
6. Verify the enabled pre-join notice, same-origin confirmed Remove and unchanged top lists. Disabling the setting again removes the page and notice.

The server checks verified Access identity on every host request and removal.
Current participant emails exist only in memory for that host view and are
never sent to other players, capture, counts, saved results or server logs.
The pre-join email notice appears only when the feature is enabled.
Removing a participant frees their place across all their tabs in that game;
it neither bans them nor deletes top-list entries.

## Hostname-only migration

The owner selected `games.ercenk.com` instead of registering another domain.
This replaces the registration-specific prerequisite in
[#10](https://github.com/Ercenk/videocastsandbox/issues/10), not its historical
record. Track the coordinated cutover and evidence in
[#13](https://github.com/Ercenk/videocastsandbox/issues/13).
Leave unrelated DNS, the existing zone and mail/MX records untouched.

The applied cutover reused the existing Access application/audience and
invitation-only policy, matching HTTP Host and TLS origin name, with TLS
verification enabled. Only the deployed environment's hostname changed; the
service was recreated without building, pulling or publishing the seasonal games.
Its checkout was at platform revision
`5cc9837a262805ed8ad3dbc4ef9ebd945ab37fdb`; the image has no source-revision
label, so that checkout SHA does **not** prove the image's source.
Health and unchanged-image checks passed. A bounded certificate
retry obtained a trusted certificate; the origin denied a request without an
Access assertion. Public signed-out pages and both socket upgrades redirected
to Access. No image rollback was needed.

The coordinator then observed authenticated `/pool` scene rendering and a fresh
same-origin capture WebSocket receiving JSON `type=state`, `count=0`. Authenticated
fetches followed `/` to `/pool` and `/play` to `/pool/play`, both ending at `200`;
`/pool/play` returned `200`, while `/healthz` and `/pool/studio` returned `404`.
No gameplay mutations were sent. An actual unapproved-account denial remains
unverified, so #13 stays open. Multi-person gameplay remains a separate check in
[#8](https://github.com/Ercenk/videocastsandbox/issues/8).

The owner's subsequent decision retires the former hostname completely.
The Cloudflare operator removed its Tunnel route, CNAME and Access destination;
the existing Access app/policy now lists only `games.ercenk.com`. The coordinator
verified that the retired name no longer resolves on resolver `1.1.1.1`, signed-out
requests to the current host still redirect to Access, and an existing signed-in
session loads `/pool/play` (`200`) and receives capture socket state. Twelve
unrelated Tunnel routes remain unchanged. No origin change accompanied retirement.

Do not restore the retired hostname, DNS, route, Access destination or a redirect.
Earlier retention/reversion procedures are superseded; their evidence remains in
#13's history. If the current service fails, investigate `games.ercenk.com` and use
the compatible [image-only rollback](#rollback) on that same hostname when
appropriate. Keep its whole-host Access policy and TLS verification intact.

## Update an existing checkout

The heading is retained for older issue links; production updates no longer
execute code from a deployment checkout. Review the batch, publish it, and wait
for green CI before the operator deploys. CI never contacts Komodo or the host.

CI publishes an immutable `sha-<full-commit>` tag and provenance after tests and
the image smoke check. Its serialized promotion copies that same manifest to
`ghcr.io/ercenk/videocastsandbox:latest`, without rebuilding, only if the commit
is still `main`'s tip. Failed, cancelled and stale runs cannot promote. `latest`
is a moving registry alias, **not** an automatic deployment or rollback target.
Record its verified digest and commit from the successful run before releasing.

1. Confirm the release window, current healthy commit and previous verified
   digest. Recreation resets rooms, not the records volume.
2. Open **Komodo > Stacks > games > Info**. In the second file,
   `compose.image.yaml`, change only `services.scene.image` to
   `ghcr.io/ercenk/videocastsandbox@sha256:<verified-latest-digest>`.
   Pinning the digest published behind `latest` makes this release exact.
3. **Save**; this does not deploy. Then **Deploy** with the default options,
   no **Force** or **Destroy**. Do not edit the base Compose file or `.env`;
   keep build, auto-update and webhooks off.
4. Wait for the operation to finish and show healthy. Verify the running
   digest/commit, signed-in play and top lists, plus the Access checks below.
   Record sanitized evidence on the release issue.

If a release changes `compose.yaml`, an image digest alone is insufficient:
the deployment operator must review/update that configuration first.
The optional host mapping can be left absent for this image-only release;
the host page then stays off.

**Do not press Cancel.** A delayed stop with exit `137` occurred during
deployment rehearsal. If a run is interrupted, inspect the operation, actual
running image and health before deploying again. There is no automatic restore;
stop on unexpected state and use the manual rollback below when compatible.

## Run a Pool playtest

**Invitation to share after verification:** Open `https://games.ercenk.com/pool/play`
in a browser, sign in with the invited email and choose a made-up handle.
Type `join`, then tap **Join party**. Post in the bottom comment box or tap the
gift icon. All gifts are simulated. Your handle and messages are visible to
others; never type personal details. Refresh to reconnect, not to rename yourself.

1. Share **`https://games.ercenk.com/pool/play`** only with approved testers. After Access
   sign-in, choose a fake handle (1–18 ASCII letters, digits, dots or underscores)
   and send `join`. Handles are case-insensitively unique. The first valid join
   reserves one seat and one handle per Access subject, including across tabs, token
   renewal, and disconnects. **80 seats** maximum. Closing a tab does not free a seat.
2. The game fills a portrait phone or centers in a 9:16 frame on desktop. Use the
   bottom composer to post comments up to 100 characters. Open the gift button
   beside it and tap a simulated gift: **3** (splash), **25** (VIP), **50**
   (confetti) or **100** (15-second DJ turn). Everyone shares
   the room, rankings and FIFO DJ queue. Handles and comments are visible to everyone
   in the room and may appear on air. Ask testers not to enter personal information.
   The app never broadcasts or persists sign-in emails or subjects. With the
   optional host feature enabled, current participant emails are held only in
   memory and visible to authorized hosts; a notice appears before joining.
   Otherwise no email roster is kept. A temporary per-run key matches returning
   testers. Cloudflare handles authentication separately.
3. Each identity can burst up to 10 commands per game across tabs, recovering
   one per second. Invalid attempts also use this allowance.
   A completed streak counts once per person. Each person can send up to 1,024 accepted
   gifts per run and have at most three waiting DJ turns; at most 80 turns can wait
   across the room. Rejected gifts do not add points. There are no hosted reset,
   fill or impersonation controls. The optional host page can remove participants.
4. **A run lasts until the process stops.** A service restart clears
   every game's room, names, rankings and streak history. Do not scale replicas. To finish testing,
   remove tester addresses from Access, then have the deployment operator apply
   `SUNDOWN_PLAYTEST=false` through a reviewed configuration update and Komodo deployment.
   A restart alone does not apply changes to `.env`.

## Verify before broadcasting

- Confirm `scene` is healthy. Inside the container the following prints `204`:
  ```sh
  docker compose exec -T scene node -e "fetch('http://127.0.0.1:8081/healthz').then(r=>console.log(r.status))"
  ```
- In a signed-out browser, `/pool`, `/pool/play`, both legacy links, an asset and both
  socket paths must encounter Access, not scene content.
  `curl -s -o /dev/null -w '%{http_code}\n' https://games.ercenk.com/pool`
  should show an Access redirect or denial (typically `302` or `403`). `/healthz` is
  not public; even signed in it returns `404` on the scene listener.
- Check an unapproved account is denied. When enabled, use two approved accounts in
  separate browser profiles. Join with different handles, confirm comments appear
  in both testers' Pool chat and gift effects appear on capture, then reload one
  tester to check the handle is restored.
  When disabled, even approved testers get `404` on `/pool/play` and `403` on `/pool/party?play`.
- On the broadcast PC, sign in as an approved operator in a dedicated WebGL-capable
  browser window. Check the scene loads, the same-origin WSS connection returns `101`
  and a state frame, and no simulator controls appear. Capture **only that window** in
  the broadcast software. Keep login and renewal screens off air; renew Access and
  reload off air if the session expires.
- Run the [local checks](README.md#checks) before publishing. They do not
  replace the signed-out and signed-in checks above. `npm run dev` and
  `npm start` are loopback rehearsal commands, **not** production entrypoints.

## Rollback

Rollback is **manual and image-only**, not automatic. In
**Komodo > Stacks > games > Info**, set the same second-file image field to the
previous verified digest, **Save**, then **Deploy** with default options.
Use neither **Force** nor **Destroy**. Preserve the records volume and all
operator configuration. Verify health, Access, signed-in play and top lists.
No rollback recovers in-memory players.

The operator-confirmed `5e3f408` image is:
`ghcr.io/ercenk/videocastsandbox@sha256:33df6076ac3e1f01f424a153a42e91bf94deba92a9d6957308e39783e7483108`.
Use the actual recorded previous healthy digest if it differs; never roll back
using the moving `latest` alias. A pre-records image can ignore retained data,
but the volume must still not be deleted.

When rolling back to `5e3f408`, an ordinary name rejected by its older validator
can make top lists unavailable and prevent new records from being saved.
The service and games remain usable; saved entries are retained, and lists
return on the newer image. Never delete, reset, rename or edit the records file
to repair this limitation.

If Compose/environment changed or compatibility is uncertain, stop and ask the
deployment operator to reconcile configuration before rollback. An interrupted
run requires checking what is actually running first. Never run `deploy.sh`,
reset Git, force-push, disable Access or delete the volume to recover.

## Troubleshooting

| Symptom | First checks |
| --- | --- |
| Komodo deploy failed or was interrupted | Inspect the operation log, actual running image and health before retrying. Do not press Cancel or assume the old image was restored. Use the previous verified digest only with compatible configuration. |
| Compose cannot start or health times out | Check required variables with `docker compose config --quiet`, confirm `docker network inspect frontend` succeeds, then inspect `docker compose ps -a` and `docker compose logs --tail=50 scene`. A missing game import can fail only at Node startup if it was not packaged. |
| Internal probe works but the browser cannot reach the page | Check the tunnel connector, `frontend` network, Traefik router and certificate. The configured host, forwarded Host and TLS origin name must agree. Leave certificate verification on. |
| Access loop, 403 or WebSocket never reaches 101 | Sign in again off air. Confirm the invited account, exact team domain and application AUD, key endpoint connectivity, preserved assertion and upgrade headers, and same HTTPS origin. Never paste the assertion or cookies into logs or tickets. |
| Capture works but a tester gets 404 | Check exact case and no trailing slash, the deployed registry, and `SUNDOWN_PLAYTEST=true`. After changing `.env`, recreate the service; `restart` does not reread it. Reload old pages after a socket path change. |
| Empty room, no controls or no sound | Hosted rooms start empty. `/<slug>` is deliberately read-only; use `/<slug>/play` on the same host. Studio seeds never cross over. Sound starts off and requires player activation; seasonal capture omits the toggle. |
| Handle taken, room full or gift rejected | Use the original signed-in identity. A disconnected player retains their seat. Wait for the burst allowance or a DJ slot; do not restart during a session to fix one person's limit. |
