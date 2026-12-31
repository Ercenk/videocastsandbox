# Private scene on alien

`https://umre.ercenk.com/` is a private scene with an optional invitation-only playtest.
The operator deploys over SSH on **alien**. These instructions do not provision DNS,
Access, Tunnel or Traefik.
The broadcast PC runs the browser and renders WebGL. The container serves `dist-hosted`
and one empty, in-memory room from a **single Node process**. It contains neither the
Vite server nor the rehearsal command handlers. There is no live TikTok integration,
money, or real gifting.

| Audience | Browser URL | Same-origin socket |
| --- | --- | --- |
| Broadcast / observers | `https://umre.ercenk.com/pool` | `wss://umre.ercenk.com/pool/party?capture` (read-only) |
| Approved testers | `https://umre.ercenk.com/pool/play` | `wss://umre.ercenk.com/pool/party?play` (opt-in only) |

These paths use the configured origin. No new hostname is needed. After Access
checks, `/` redirects to `/pool` and `/play` to `/pool/play` (HTTP 302, preserving
the query string). The old hosted `/party` socket is not accepted; reload any
already-open windows after deployment. Keep the local studio on loopback only.

## Operator setup

1. In Cloudflare Zero Trust, create a **self-hosted Access application** for
   `umre.ercenk.com` with the path **empty**, covering the whole hostname. Create an
   **Allow** policy using **Emails** with the exact operator and invited tester email
   addresses. Enable a trusted identity provider or Cloudflare One-time PIN so each
   person signs in separately. Do not allow everyone, shared logins, service tokens or
   bypass paths (including assets, WebSocket upgrades or health checks). Use the default
   RS256 signing. Record the application **AUD** tag and the team domain, not a login token.
   All approved people can view capture and, when enabled, play. There is no hosted
   administrator or studio role. Choose a short application session duration.
2. Confirm Traefik on alien uses Docker network `frontend`, entry point `websecure` and
   resolver `cf` with DNS challenge permissions to issue a certificate for `umre.ercenk.com`.
   The Compose router matches only ``Host(`umre.ercenk.com`)`` across **all paths**.
   Traefik must preserve the Host header, Access assertion and WebSocket upgrade.
3. On the operator-managed Cloudflare Tunnel, route the public hostname `umre.ercenk.com`
   (no path) to **`https://traefik:443`**. Set **HTTP Host Header** and **Origin Server Name**
   (TLS SNI/certificate name) both to **`umre.ercenk.com`**. Keep TLS verification **on**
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

Edit `.env` locally on alien. Keep `SUNDOWN_HOSTNAME=umre.ercenk.com`. Set
`SUNDOWN_ACCESS_TEAM_DOMAIN` to the lowercase team domain ending in `.cloudflareaccess.com`
(no scheme or path), and `SUNDOWN_ACCESS_AUD` to this application's AUD tag. All three
values are required. No Cloudflare credentials, session cookies or private keys are needed.
Do not commit `.env`. If changing hostname, update Access, DNS, Tunnel Host and TLS name together.

Leave `SUNDOWN_PLAYTEST=false` for capture only. **Only** `SUNDOWN_PLAYTEST=true`
enables play. After checking the Access allowlist, set it in `.env` and run:

```sh
./deploy.sh
```

The service runs as `node` with a read-only filesystem, no Linux capabilities, and no
published ports. Traefik uses container port `8080`. The internal probe runs only on the
container's own `127.0.0.1:8081`; it checks process readiness, not external Access availability.
## Update an existing checkout

After a push to `main`, run the same command from the clone on alien:

```sh
cd videocastsandbox
./deploy.sh
```

The script checks the branch, expected GitHub origin, tracked changes and ignored
`.env`. It fetches only `origin/main`, refuses local-only commits and fast-forwards
without resetting or stashing. It then validates Compose, rebuilds and recreates
as needed, waits up to 120 seconds for health and prints status. It does not
overwrite `.env` or change Access, DNS or the tunnel. Recreating the service
ends the current playtest, so schedule updates between runs.

On failure, stop and inspect `git status`, `docker compose ps -a` and
`docker compose logs --tail=50 scene`. A fast-forward is not rolled back if
the build or health check fails. Resolve the cause and rerun `./deploy.sh`.
`docker compose down` stops the service without deleting the shared network.

## Run a playtest

1. Share **`https://umre.ercenk.com/pool/play`** only with approved testers. After Access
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
3. Each identity can burst up to 10 commands across tabs, recovering one per second.
   A completed streak counts once per person. Each person can send up to 1,024 accepted
   gifts per run and have at most three waiting DJ turns; at most 80 turns can wait
   across the room. Rejected gifts do not add points. There are no hosted reset,
   fill, moderation or impersonation controls.
4. **A run lasts until the process stops.** `docker compose restart scene` clears the
   room, names, rankings and streak history. Do not scale replicas. To finish testing,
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
  `curl -s -o /dev/null -w '%{http_code}\n' https://umre.ercenk.com/pool`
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
- For local verification with Node 24: `npm ci`, `npm test`, `npm run build:hosted`,
  then `node tests/playtest.mjs` with Edge installed (or set `BROWSER=chrome`).
  Tests sign synthetic assertions locally; they need no Cloudflare account. `npm run dev`
  and `npm start` are loopback rehearsal commands, **not** production entrypoints.
