# LIVE game platform

One Node process hosts independent games on one origin. Each registered game
gets in-memory state, a read-only capture and private phone play. Pool keeps
its 9:16 capture and loopback-only studio; the three Turkish seasonal games
add touch controls and optional isolated rooms. No mode connects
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

## Turkish seasonal games

| Game | Local player link | Core loop |
| --- | --- | --- |
| Bayram Ziyareti | [Open](http://127.0.0.1:5173/bayram-ziyareti/play) | Visit 16 homes, greet elders and collect sweets in three minutes. |
| Sıla Yolu | [Open](http://127.0.0.1:5173/sila-yolu/play) | Change lanes, pack presents and arrive to a chosen-family welcome in up to four minutes. |
| İftar Sofrası | [Open](http://127.0.0.1:5173/iftar-sofrasi/play) | Cook on two stoves, complete sets and seat neighbours before the lanterns light. |

These are **local and protected private P0 rehearsals**, not public launches.
First use opens a skippable Turkish **Alıştırma** before admission; `?` replays it.
Follow the highlighted scene objects, then enter your name for the real round.
Practice has its own shortened/paused clock and never spends a shared round or
score. Each lobby states the goal; idle guidance returns during the first round.
Bayram shows two greeting steps and a readiness ring. Sıla collects presents
automatically when the car drives through them; steer away to skip. In İftar,
tapping a dish uses a free stove, ready pots serve to the table, and the four
course slots explain how to open seats for neighbours.

Enter a Turkish name (and hometown for Sıla Yolu). A ten-second lobby fills
empty places with labelled computer players. Separate browser profiles can
play together. A local profile retains an opaque rehearsal key; on the host,
Access still supplies the identity. Disconnects retain the seat for 30 seconds.
Use **Özel oda oluştur** before joining to create a scoped room, then share
its link. Keep `?room=…` on both play and capture links to watch the same room.
Links on `127.0.0.1` work only on that computer.

`/<slug>` is read-only; `/<slug>/play` and local `/<slug>/studio` use the
game's own controls. Hosted play still requires `SUNDOWN_PLAYTEST=true`,
approved Access sign-in and the same-origin socket. Sharing a link does not
grant Access permission. Public name-only entry remains deferred.

All support choices use **Deneme** tokens, not real money, and appear before
play only. The server enforces one of each support per round and awards a free
support every third finish. An internally cancelled round refunds reservations;
process restart clears all state and test balances. No payments, free-text
messages, contacts or location collection. Minimal first-party counters live
in room memory; share counters mean an initiated action, not confirmed delivery.
See [approved game requirements and boundaries](docs/PRD.md#req-12).

The next locally authorized follow-up adds disclosed daily/weekly seasonal records
and winner-focused results ([#14](https://github.com/Ercenk/videocastsandbox/issues/14)).
To rehearse record persistence, initialize a JSON file outside the repository
with `node server/records.ts init <absolute-file>` and set `SUNDOWN_RECORDS_FILE`
to that file before starting the local preview. Missing or invalid storage
leaves games playable and marks the list unavailable. Listing defaults on only
after the visible notice, with one-tap off and a remembered device choice.
Only finished, currently listed human scores are saved. The list screen can
withdraw exactly proven entries from the connected participant; unverified older
entries may remain, and the interface says so. See
[volume operations](HOSTING.md#seasonal-record-volume--next-local-only-version)
before any separately approved deployment.

## Checks

The next local-only version serves the illustrated selector at
`http://127.0.0.1:5173/`. Every card opens its registered game's play page.
The hosted selector retains Access protection; `/play` keeps its Pool redirect
and query. Adding a game also supplies `home.ts` metadata and original artwork
in its own folder. No live WebGL scenes run on the selector.
Publication still needs review and an explicit commit/push go-ahead. The user
will perform the operator release; the beta timing hold has been lifted.
Run `node tests/home-browser.mjs` after both builds for the phone/desktop,
link, live available-place meters and sub-400 kB sharp-art payload check.
While iterating, check affected flows at 320×568, 390×844 and 430×932; run all
nine sizes and full suites once per release, not after every fix. Set
`PORTRAIT_MATRIX=1` for the full home/availability matrix. Real-time full rounds
are needed only when timing or rules change.

Quotas are 60 for each seasonal game and 80 for Pool, across shared/private
rooms. Connected tabs share one place per signed-in person per game. Waiting,
watching and breaks retain it; disconnects reserve it for 30 seconds. Pool's
reservations remain until restart. Home and join meters update every five
seconds, pause when hidden and hide on unavailable counts. Full games stay
open and retry refused joins when a place opens, without reloading.
For the pending user-operated upgrade and volume-preserving rollback, follow
[the guarded manual steps](HOSTING.md#update-an-existing-checkout), only after
review, publication and green CI.

Run from the repository root. The disposable browser scripts below use **built**
output, not the running dev server. Rebuild after changes. They require installed Edge
by default, or set `BROWSER=chrome` for installed Chrome.

```sh
npm test
npm run build
npm run build:hosted
node tests/browser.mjs
node tests/playtest.mjs
node tests/seasonal-browser.mjs
node tests/session-browser.mjs
node tests/sila-race-browser.mjs
```

The Sıla race check also verifies neutral tied starts, the large place/rival-chip
HUD, accessible projected scores, place-change colours, reduced motion and hint
retirement after two acknowledged lane changes. With `ARTIFACT_DIR` set, it saves
390×844 start, mid-race and overtake screenshots alongside its race evidence.

Both builds type-check. [Studio smoke](tests/browser.mjs) starts a disposable
preview on port 5198, fills and resets that room, and checks the hosted
capture bundle. [Private smoke](tests/playtest.mjs) uses synthetic identities,
a loopback server and intercepted browser traffic. Neither verifies live
Cloudflare or deploys anything. For targeted tests and a two-game exercise,
see [verification](docs/authoring.md#verify-two-games).

The seasonal browser check uses two independent profiles and a read-only
capture for each game, exercises gameplay, reload, results, rematch and image
download at 390px. Its accelerated server clock exists only in the disposable
test process on ports 5196/5197, never in production. Set `ARTIFACT_DIR` to an
existing review-output directory to save screenshots. These desktop Edge
checks do not establish real-phone/4G readiness, TikTok/Safari compatibility,
cultural/legal review, fairness targets or a deployed release.

Set `PORTRAIT_MATRIX=1` for the seasonal and first-play browser checks to add
touch-emulated layout checks at 320×568, 360×560, 360×640, 375×553, 375×667,
390×664, 390×844, 412×732 and 430×932. They check phase/target geometry,
clipped visible text against independent labels and UI surfaces, complete
results rows, first-tap admission, resizing, simulated safe areas,
keyboard-height admission and the non-pausing landscape overlay. Use
`SEASONAL_TEST_PORT` to select a free disposable seasonal fixture port.
`PORTRAIT_COLLECT=1` gathers layout failures across phases before failing;
it does not relax assertions. `ARTIFACT_DIR` saves the three review sizes.
Keyboard-height join forms can scroll internally; the game page cannot.
The seasonal matrix includes separately labelled synthetic presentation
snapshots for full cargo, expired boosted stoves with cold pots, crowded
house tags and full-roster results. `PORTRAIT_TEXT_FIXTURES_ONLY=1` runs those
fixtures after real admission/start instead of the full gameplay checks;
it is not authoritative gameplay or real-device evidence.

With the current preview running, `node tests/first-play-browser.mjs` follows
only highlighted objects through each practice and an **unaccelerated** private
round on that actual preview. It checks a completed visit, automatic gift and
seated guest; allow about four and a half minutes. `PREVIEW_URL` overrides
`http://127.0.0.1:5173`, `PRACTICE_ONLY=1` runs just practice/replay checks, and
`ARTIFACT_DIR` saves each instructional step. These are isolated loopback rooms,
not multi-person acceptance. Vite does not reload Node game rules: restart the
preview after server-side changes and verify that same live port before sharing it.

The session browser check exercises prompt matching, private late seating,
readiness, breaks and automatic rematches in disposable rooms. With the actual
preview restarted, set `ARTIFACT_DIR` and run
`node tests/competition-realtime.mjs` for two consecutive **unaccelerated**
rounds per seasonal game through two independent profiles. It runs the games
in parallel, takes about eight and a half minutes, checks live/final places
and fixed computer levels, and leaves both scripted players on a voluntary
break. `REALTIME_URL` overrides the loopback preview URL. Its legal scripted
inputs are transport checks, not invited-person acceptance or human win rates.

The Sıla race check uses two independent human profiles and a read-only capture,
physical lane taps, shared projected standings, visible overtakes, the arrival/
welcome/results sequence and a twenty-car room. By default it uses a disposable
built server and accelerated clock on ports 5224/5225. Set `REAL_RACE=1` to run a
full **unaccelerated** race on the refreshed preview at `127.0.0.1:5173` instead;
`ARTIFACT_DIR` saves screenshots and score/standing evidence. Automated independent
profiles are not a substitute for invited-person multiplayer acceptance.
