# Private LIVE game host on alien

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
The operator deploys over SSH on **alien**. These instructions do not provision DNS,
Access, Tunnel or Traefik.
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
`/` and `/play` redirect to the first registered game (currently `/pool` and
`/pool/play`) with HTTP 302 and the original query. The unscoped hosted `/party`
socket is not accepted. Keep `/<slug>/studio` on loopback only.

## Publish another game

Follow the [authoring steps](docs/authoring.md), preview the new local studio
and capture, and run both builds and the tests. Publish its folder and the one
registry entry together on `main`. The same `./deploy.sh` rebuilds all games,
including their browser assets and registered Node modules. No per-game hostname,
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
cannot distinguish observers from players. Save only a verified healthy image
as `sundown-rooftop:previous`. After `./deploy.sh`, verify the checkout matches
the pushed revision, the running image contains the expected registry/runtime,
the container is healthy and its internal probe returns 204. Signed-out
capture, play, assets and socket-upgrade requests for all four games must
encounter Access, never game content. The operator separately checks signed-in
flows. Do not mark real-phone, real-player or cultural/legal acceptance complete
from these automated checks.

## Operator setup

1. In Cloudflare Zero Trust, create a **self-hosted Access application** for
   `games.ercenk.com` with the path **empty**, covering the whole hostname. Create an
   **Allow** policy using **Emails** with the exact operator and invited tester email
   addresses. Enable a trusted identity provider or Cloudflare One-time PIN so each
   person signs in separately. Do not allow everyone, shared logins, service tokens or
   bypass paths (including assets, WebSocket upgrades or health checks). Use the default
   RS256 signing. Record the application **AUD** tag and the team domain, not a login token.
   All approved people can view capture and, when enabled, play. There is no hosted
   administrator or studio role. Choose a short application session duration.
2. Confirm Traefik on alien uses Docker network `frontend`, entry point `websecure` and
   resolver `cf` with DNS challenge permissions to issue a certificate for `games.ercenk.com`.
   The Compose router matches only ``Host(`games.ercenk.com`)`` across **all paths**.
   Traefik must preserve the Host header, Access assertion and WebSocket upgrade.
3. On the operator-managed Cloudflare Tunnel, route the public hostname `games.ercenk.com`
   (no path) to **`https://traefik:443`**. Set **HTTP Host Header** and **Origin Server Name**
   (TLS SNI/certificate name) both to **`games.ercenk.com`**. Keep TLS verification **on**
   (`No TLS Verify` off). The connector must resolve and reach Traefik. Ensure Cloudflare
   WebSockets are enabled. Do not route directly to the container or expose a host port.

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

After signing in to alien, use a dedicated checkout with Git, Bash 4+ and
Docker Compose v2 or newer supporting `up --wait --wait-timeout`. Use a GitHub
account with read access. The default branch is `main`.

```sh
git clone https://github.com/Ercenk/videocastsandbox.git
cd videocastsandbox
docker network inspect frontend >/dev/null
cp -n .env.example .env
```

Edit the ignored `.env` locally on alien using [.env.example](.env.example).
Keep `SUNDOWN_HOSTNAME=games.ercenk.com`. Set
`SUNDOWN_ACCESS_TEAM_DOMAIN` to the lowercase team domain ending in `.cloudflareaccess.com`
(no scheme or path), and `SUNDOWN_ACCESS_AUD` to this application's AUD tag. All three
values are required. No Cloudflare credentials, session cookies or private keys are needed.
Do not commit `.env`. If changing hostname, update Access, DNS, Tunnel Host and TLS name together.
Existing installs keep the `SUNDOWN_*` names and the `scene` service in
[compose.yaml](compose.yaml). Do not replace an existing `.env` with the example.

Leave `SUNDOWN_PLAYTEST=false` for capture only. **Only** `SUNDOWN_PLAYTEST=true`
enables play for all registered games. After checking the Access allowlist, set it in `.env` and run:

```sh
./deploy.sh
```

The service runs as `node` with a read-only filesystem, no Linux capabilities, and no
published ports. Traefik uses container port `8080`. The internal probe runs only on the
container's own `127.0.0.1:8081`; it checks process readiness, not external Access availability.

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

After a push to `main`, enter the clone on alien. Before updating a healthy
installation, record its revision and tag the running image locally for
[rollback](#rollback). Run these commands from the clone, not its parent:

```sh
git rev-parse HEAD
docker compose ps
docker image tag "$(docker compose images -q scene)" sundown-rooftop:previous
./deploy.sh
```

Only replace `previous` with a **verified healthy** image. If the service is
missing or unhealthy, stop and investigate instead of overwriting the fallback.
The [script](deploy.sh) checks the branch, expected GitHub origin, tracked changes and ignored
`.env`. It fetches only `origin/main`, refuses local-only commits and fast-forwards
without resetting or stashing. It then validates Compose, rebuilds and recreates
as needed, waits up to 120 seconds for health and prints status. It does not
overwrite `.env` or change Access, DNS or the tunnel. Recreating the service
ends all current playtests, so schedule updates between runs.

On failure, stop and inspect `git status`, `docker compose ps -a` and
`docker compose logs --tail=50 scene`. A fast-forward is not rolled back if
the build or health check fails. Resolve the cause and rerun `./deploy.sh`.
`docker compose down` stops the service without deleting the shared network.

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
   The app does not save or broadcast sign-in emails or subjects; it uses a temporary
   per-run key to match a returning tester. Cloudflare handles authentication separately.
3. Each identity can burst up to 10 commands per game across tabs, recovering
   one per second. Invalid attempts also use this allowance.
   A completed streak counts once per person. Each person can send up to 1,024 accepted
   gifts per run and have at most three waiting DJ turns; at most 80 turns can wait
   across the room. Rejected gifts do not add points. There are no hosted reset,
   fill, moderation or impersonation controls.
4. **A run lasts until the process stops.** `docker compose restart scene` clears
   every game's room, names, rankings and streak history. Do not scale replicas. To finish testing,
   remove tester addresses from Access, set `SUNDOWN_PLAYTEST=false`, then run
   `docker compose up -d --force-recreate scene` to apply the flag and drop connections.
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

There is no automatic rollback. If the build failed before recreation, check
`docker compose ps -a` and `docker compose images scene` first: the old service
may still be healthy. Do not restart it merely because Git advanced.

For an urgent **image-only** rollback, use the saved `previous` tag only if the
current Compose file, routes and environment are compatible with that release.
Confirm the tag exists, then run from the clone on alien:

```sh
docker image inspect sundown-rooftop:previous --format '{{.Id}}'
docker compose config --quiet
docker image tag sundown-rooftop:previous sundown-rooftop:local
docker compose up -d --no-build --pull never --force-recreate --wait --wait-timeout 120 scene
docker compose ps
```

Stop on an error. Recheck health, Access, capture and the tester page using
the restored version's URLs. This replaces the container, **not** the checkout,
configuration or data. No image can recover the previous in-memory sessions.
Do not rerun `./deploy.sh` against a known-bad `main`: it rebuilds that revision.

If the tag is missing, the configuration changed, or a durable rollback is
needed, publish a reviewed fix or revert **as a new commit on `main`**. Restore
compatible operator settings locally without committing them. Then run
`./deploy.sh` and repeat [verification](#verify-before-broadcasting). Do not
reset the deployment checkout, force-push or disable Access to recover.

## Troubleshooting

| Symptom | First checks |
| --- | --- |
| Update script refuses the checkout | Inspect `git status --short --branch`, `git remote get-url origin`, `git check-ignore .env` and `git log --oneline origin/main..HEAD`. Resolve local work separately; the script neither stashes nor discards changes. |
| Compose cannot start or health times out | Check required variables with `docker compose config --quiet`, confirm `docker network inspect frontend` succeeds, then inspect `docker compose ps -a` and `docker compose logs --tail=50 scene`. A missing game import can fail only at Node startup if it was not packaged. |
| Internal probe works but the browser cannot reach the page | Check the tunnel connector, `frontend` network, Traefik router and certificate. The configured host, forwarded Host and TLS origin name must agree. Leave certificate verification on. |
| Access loop, 403 or WebSocket never reaches 101 | Sign in again off air. Confirm the invited account, exact team domain and application AUD, key endpoint connectivity, preserved assertion and upgrade headers, and same HTTPS origin. Never paste the assertion or cookies into logs or tickets. |
| Capture works but a tester gets 404 | Check exact case and no trailing slash, the deployed registry, and `SUNDOWN_PLAYTEST=true`. After changing `.env`, recreate the service; `restart` does not reread it. Reload old pages after a socket path change. |
| Empty room, no controls or no sound | Hosted rooms start empty. `/<slug>` is deliberately read-only; use `/<slug>/play` on the same host. Studio seeds never cross over. Pool needs WebGL 2 and a click to enable audio; silent games omit the toggle. |
| Handle taken, room full or gift rejected | Use the original signed-in identity. A disconnected player retains their seat. Wait for the burst allowance or a DJ slot; do not restart during a session to fix one person's limit. |
