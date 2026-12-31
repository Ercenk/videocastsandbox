# LIVE game platform

One Node process hosts independent games on one origin. Each registered game
gets one in-memory room, a clean 9:16 capture, a private phone playtest and a
loopback-only studio. **Pool is the only registered game.** No mode connects
to TikTok, processes purchases, records or broadcasts anything.

| I want to… | Start here |
| --- | --- |
| See requirements, delivery history and next work | [Living PRD](docs/PRD.md) · [Issue workflow](AGENTS.md) · [GitHub Issues](https://github.com/Ercenk/videocastsandbox/issues) |
| Run Pool or check a change | [Local rehearsal](#rehearse-locally) · [Checks](#checks) |
| Build another game | [Copy the starter and register one slug](docs/authoring.md) |
| Understand the host | [Architecture, source map and event flow](docs/architecture.md) |
| Invite testers | [Pool onboarding](HOSTING.md#run-a-pool-playtest) |
| Operate the service | [Deployment](HOSTING.md) · [Rollback](HOSTING.md#rollback) · [Troubleshooting](HOSTING.md#troubleshooting) |

## Rehearse locally

Use Node 24+, npm and a browser with hardware-accelerated WebGL 2 for Pool.
Run these commands at the repository root:

```sh
npm ci
npm run dev
```

Open [Pool studio](http://127.0.0.1:5173/pool/studio). For a built preview,
stop the dev server with Ctrl+C, run `npm run build`, then `npm start`.
Both default to `127.0.0.1:5173`. Set `PORT` before starting to change it.
Do **not** expose the studio through a tunnel. [Hosted play](HOSTING.md)
is a separate process with Access checks and no developer controls.

### Sundown · Rooftop Pool Party

Nine example guests and past gifts populate the local room on startup.
After installation, Pool's fonts, artwork and synthesized audio work offline.

1. Enter a username or roll the dice. Send any nonblank comment to join.
   Reuse the same handle to interact as that guest. A gift also joins its sender.
2. Click a gift to send the displayed amount immediately, or enter a custom
   total and click **Send gift**. Each click is a new **completed streak**.
3. **Fill crowd** adds synthetic guests up to 80 without evicting anyone.
   At capacity, use an existing handle. **Reset room** clears this game's
   guests, rankings, timers, gift history and DJ queue. It does not reseed.
4. **Open capture** opens [a control-free view](http://127.0.0.1:5173/pool).
   Use a 1080 × 1920 browser source or crop a dedicated browser window to 9:16.
   In OBS or LIVE Studio, capture that view rather than the studio. Audio starts
   muted: use **Sound off** in rehearsal or click the capture scene to toggle
   its soundtrack and effects. Enable audio in only one window to avoid echo.

| Coins in one completed streak | Action |
| --- | --- |
| 1–4 | Splash for 3 seconds |
| 5–29 | Gold VIP float for 20 seconds; another VIP streak renews the timer |
| 30–99 | Champagne, confetti, screen shake and an audible pop if sound is enabled |
| 100+ | 15 seconds in the DJ booth with a named LED shoutout; later requests wait in arrival order |

**VIP Table Hosts** ranks up to five positive cumulative session totals,
breaking ties in join order. Four separate 25s add 100 to the leaderboard but
do not trigger the DJ booth. One 100 gives exactly one turn. The
[Pool rules](games/pool/server.ts) ignore intermediate updates and repeat
finals for the same handle and streak ID. The feed keeps the latest 15 events.
Avatars are procedural; long labels truncate and a full crowd uses smaller text.

## Private group playtest

Hosting stays **read-only by default**. See the [alien runbook](HOSTING.md)
to allow specific tester email addresses in Cloudflare Access and opt in with
`SUNDOWN_PLAYTEST=true`. This enables `/<slug>/play` for all registered games.
Share `/pool/play` only after Access is in place. Keep `/pool` open separately
as the control-free capture of that room.

## Checks

Run from the repository root. The browser scripts use **built** output, not
the running dev server. Rebuild after changes. They require installed Edge
by default, or set `BROWSER=chrome` for installed Chrome.

```sh
npm test
npm run build
npm run build:hosted
node tests/browser.mjs
node tests/playtest.mjs
```

Both builds type-check. [Studio smoke](tests/browser.mjs) starts a disposable
preview on port 5198, fills and resets that room, and checks the hosted
capture bundle. [Private smoke](tests/playtest.mjs) uses synthetic identities,
a loopback server and intercepted browser traffic. Neither verifies live
Cloudflare or deploys anything. For targeted tests and a two-game exercise,
see [verification](docs/authoring.md#verify-two-games).
