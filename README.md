# Sundown · Rooftop Pool Party

Run a simulated comment-and-gift party on one PC. The rehearsal and clean capture
are two views of one in-memory Node process. The private Docker variant serves
the same scene, **without the developer studio**. No mode connects to TikTok,
handles real gifts, monetizes, records or broadcasts anything.

## Rehearse locally

Use Node.js 24+, npm and a WebGL 2 browser with hardware acceleration. From this directory:

```sh
npm ci
npm run dev
```

Open **[Rehearsal studio](http://127.0.0.1:5173/)**. Nine example guests and
some past gifts populate the room on startup. No network service is needed after
installing dependencies; fonts, artwork and synthesized audio are local.

1. Enter a username or roll the dice. Send any nonblank comment to join.
   Reuse the same handle to interact as that guest. A gift also joins its sender.
2. Click a gift to send the displayed amount immediately, or enter a custom
   total and click **Send gift**. Each click is a new **completed streak**.
3. **Fill crowd** adds synthetic guests up to 80 without evicting anyone.
   At capacity, use an existing handle. The reset button clears the entire
   room, including the rankings and DJ queue, after confirmation.
4. **Open capture** opens [a control-free view](http://127.0.0.1:5173/?capture).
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

**VIP Table Hosts** ranks the five highest cumulative session totals, breaking
ties in join order. Four separate 25s add 100 to the leaderboard but do not
trigger the DJ booth. One 100 gives exactly one turn.

## Private group playtest

Hosting stays **read-only by default**. See the [alien runbook](HOSTING.md)
to allow specific tester email addresses in Cloudflare Access and opt in with
`SUNDOWN_PLAYTEST=true`. Only share `/pool/play` after Access is in place.
Keep `/pool` open separately as the control-free capture of the shared room.

Each approved tester signs in, chooses a public fake handle, types `join` and
selects **Join party**. They can then post comments and send any of four
simulated gift presets. No payments or real coins are involved. The server
assigns the handle to that verified person until the process restarts, including
across tabs and reconnects. A closed tab does not free a seat. Other viewers see
the handle, comments and gifts, not sign-in details. Never post personal data.

## Boundaries and checks

- The studio binds only to loopback. Do **not** tunnel or expose the rehearsal server.
  `npm run build` then `npm start` runs its built version locally. Set `PORT`
  to change the default port. Stop with Ctrl+C.
- `server/adapter.ts` handles local commands. A future approved live
  adapter should feed normalized `Entry` values (`src/protocol.ts`) to
  `Room.receive` in `server/scene.ts` with server time, not send studio commands
  from a public page.
  Supply an immutable sender identity and a stable streak ID across updates, and
  send the **total** coins, not a delta. Only the first final for a sender and
  streak ID counts. Fill and reset are local commands, not live events.
- Local rehearsal identity is a case-insensitive handle (1–18 letters, digits, dots
  or underscores). Rehearsal retains 15 activity rows, all scoring and completed
  IDs until reset or process exit. Refresh and reconnect restore a snapshot;
  one-shot effects are not replayed. Long nameplates truncate, and an 80-person
  crowd trades label size for occupancy. Avatars are procedural stand-ins.
- `npm test` runs game, WebSocket and synthetic Access tests. After both
  `npm run build` and `npm run build:hosted`, run `node tests/browser.mjs`
  for an isolated browser check (port 5198, installed Edge by default; set
  `BROWSER=chrome` for Chrome). Run `node tests/playtest.mjs` to exercise the
  hosted build with synthetic identities and the real server on loopback.
  Both tests intercept HTTPS and WSS locally; neither validates a live
  Cloudflare installation. Local studio traffic never enters the hosted room.
