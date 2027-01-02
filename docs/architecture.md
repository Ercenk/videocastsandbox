# How a LIVE room works

[Start here](../README.md) · [Write a game](authoring.md) · [Operate the host](../HOSTING.md)

**The server decides what happened; the browser draws it.** One server
process keeps Pool's default room and a bounded directory of seasonal rooms.
Seasonal players share waiting rooms or select isolated private rooms.
A capture window and a tester
see the same game when connected to the same host, slug and room key. A local studio
and the deployed site never share state, even if both URLs contain `pool`.

## Routes and modes

Use the exact slug from the [registry](../games/registry.ts), without a
trailing slash. The browser builds the socket URL from the current origin.

| Server | Page | WebSocket | Who can send what |
| --- | --- | --- | --- |
| Local | `/<slug>/studio` | `/<slug>/party` | Operator chooses senders, comments, streaks, fill and reset |
| Local | `/<slug>` | `/<slug>/party?capture` | Read-only; sending a command returns an error |
| Hosted | `/<slug>` | `/<slug>/party?capture` | Access-approved observer; sending data closes the socket |
| Hosted, play enabled | `/<slug>/play` | `/<slug>/party?play` | Approved individual joins once, then comments and sends preset gifts as that alias |

Both servers serve the illustrated game selector at `/`; hosted access is
authenticated. `/play` redirects to the first game's tester page, retaining
the query string. The local legacy `/party` socket selects Pool. There is
no hosted `/party` alias. Pool sockets retain the exact mode suffix above.
Seasonal sockets may additionally use `room=<16 lowercase hex characters>`.
Local seasonal play also sends an opaque UUID `session`; hosted sockets never
accept that identity field. A page query does not grant writes.

### Structured seasonal play

`GameMeta.direct` selects the optional game-owned control shell. Pool and the
starter still use `Entry` without changes. Seasonal clients join through
`Playtest`, then send `{type:"action",action:{kind:…}}`, never an alias.
`Playtest` resolves the sender against a private, immutable participant-object
binding; an expired name being reused cannot restore its previous owner's
authority. The game's `act` validates indices, phase, ownership, timing and
capacity and calculates scores from server time. Browser ticks animate only.

[The seasonal directory](../server/sessions.ts) reuses shared waiting rooms and
routes valid new joins away from full, running or completed rounds, including
when the admission form became stale. The next lobby starts within ten seconds.
Hosted matching remains behind the same Access and origin checks; shared does
not mean anonymous. Concurrent tabs follow the same immutable identity and room.
Private-link late arrivals watch in a separate queue and join the next round;
they never become zero-score participants in the round they missed.

[Seasonal rooms](../server/seasonal.ts) handle ten-second lobbies, deterministic
fill, results, rematches, test balances and reconnect deadlines. Results have a
fifteen-second automatic continuation deadline for eligible people. Readiness is
individual; only unanimous connected humans can start early. A break is explicit,
and a full round without accepted gameplay input excludes that person from
automatic enrollment. An entirely paused room has no fake countdown or bot-only
loop. Next-round Deneme reservations leave completed scoring unchanged and keep
the original costs, earned free choices and cancellation refunds.

Concurrent
tabs reference-count the connection. A last-tab disconnect keeps the seat for
thirty seconds, including across rematches. Returning shared players who paused
can enter another waiting room without losing their alias, profile or balances;
private participants stay in their linked room. Closed, unobserved seasonal
sessions are reclaimed lazily after the reconnect grace period, stopping the old
clock. Quotas allow 60 real people per seasonal game and 80 in Pool, across
shared/private rooms. One identity holds one place per game across tabs,
waiting, play, watching, breaks and reconnect grace; bots and captures do not
count. Pool reservations remain until restart unless an enabled host removes
the participant. The quota-derived seasonal directory permits 183 rooms,
plus Pool's singleton, with per-game allocation safeguards. This replaces the
old shared 96-room limit, which could starve another game's nearly-empty rooms.
Protected availability responses contain only game/quota/taken. Home and join
poll every five seconds, pause when hidden, and omit failed counts rather than
guessing. Full joins can retry when a place opens without reloading.

Unscoped capture pins the active shared round and its continuing results rather
than chasing every new lobby. It switches predictably to another active room
when the old room empties or everyone pauses. Private captures stay scoped.

The [Turkish shell](../src/seasonal-shell.ts) owns name entry, pre-round
Deneme choices, preset invitations, score-component lists and PNG/WhatsApp
sharing. Each registered game owns its scene and authoritative rules.
Minimal in-memory counters contain totals, not contacts, precise locations or
Access identities. Local storage remembers the opaque rehearsal key, last
visit day, listing choice/notice and device best/series bookkeeping. These are
device preferences, not accounts; Access claims and emails never enter app
local storage. There is no durable telemetry/export service.

## Source map

| Responsibility | Implementation |
| --- | --- |
| Registration | [Registry](../games/registry.ts) validates ordered slugs. [Server loader](../server/games.ts) imports their server definitions at startup, not from request paths. [Vite](../vite.config.ts) checks required files, maps local pages and strips the studio template from the hosted build. |
| Local rehearsal | [Entry point](../server.ts), [loopback transport](../server/transport.ts), [studio adapter](../server/adapter.ts) and [room wrapper](../server/room.ts) manage optional seeding, validation, fill and reset. |
| Hosted service | [HTTP and WebSocket server](../server/hosted.ts) serves built assets, verifies Access and origin, and selects a room and viewer set. [Playtest](../server/play.ts) binds aliases and enforces limits. |
| Shared boundary | [Input validation](../server/input.ts), [types](../src/protocol.ts) and [clock](../server/scene.ts) define the common messages, names, text and scheduling. |
| Browser | [Shell](../index.html), [phone controls](../src/play.html), [styles](../src/style.css) and [client](../src/main.ts) handle presentation mode, lazy game loading, chat, gift buttons, optional audio and reconnect. |
| Game | [Pool](../games/pool) owns admission, actions, ranking, deadlines, public data, visuals and sound. The [meter starter](../templates/starter) implements the same interfaces with different rules and a DOM renderer. |

## Follow a gift from input to capture

1. **Select a room.** The socket path selects a registered game. Local sockets
   require a matching loopback host and origin. Hosted HTTP and socket upgrades
   require a valid Access assertion for the configured host. Hosted sockets also
   require the exact HTTPS origin. A capture socket never becomes a controller.
2. **Normalize the input.** Local studio commands supply a handle and can model
   intermediate or final streaks. Hosted play resolves the sender from the verified
   identity and checks the chosen amount against that game's metadata. A tap is
   one completed simulated streak. Both paths deliver a typed `Entry` and server
   time to the game; neither gives the browser direct access to room state.
3. **Apply the rule.** The game checks the streak, decides the effect, updates
   scores and records public activity. For example, Pool's 25-coin action grants
   a 20-second float; the shared host knows neither that threshold nor that timer.
   `true` means publish, `false` means no change. Expected input errors go only
   to the sender as `{ type: 'error', message }`.
4. **Publish and schedule.** `roomClock` broadcasts a full public snapshot to
   that game's connected viewers and schedules its earliest deadline. It calls
   `expire(now)` when due and schedules again. The transports also catch up
   expired effects on connection and input. There is no browser tick protocol.
5. **Render.** The shared client updates the controls and feed where present.
   The game's renderer draws the snapshot in the same scene element for all
   views. Capture has no chat composer or gift controls, but its socket still
   receives the public feed. Keep private information out of snapshots.

## Identity, messages and lifetime

The [protocol](../src/protocol.ts) is JSON over WebSocket, not an HTTP command API.
These are examples of the two **different** input shapes for the same Pool gift:

```json
{"type":"gift","name":"Sky","streakId":"demo-1","coins":25,"final":true}
```

That is a local `Command`. The hosted tester first sends
`{"type":"join","name":"Sky","text":"join"}`. After acceptance, the equivalent
`PlayCommand` has **no** name, identity or `final` field:

```json
{"type":"gift","streakId":"f5ec5b60-f0c4-4345-9579-15a773238122","coins":25}
```

Use a new lowercase UUID v4 for each distinct simulated gift. Later comments
use `{"type":"comment","text":"Hello"}`. Play rejects extra fields, arbitrary
amounts and studio commands. Local custom totals are whole numbers from 1 to
999,999. The transports accept text frames up to 8,192 bytes. Comments are
trimmed, nonblank and at most 100 Unicode code points on the server.

For play, the host requires signed nonblank `sub` and `email` claims. A
per-process random key and the subject produce an opaque identifier. The
per-game playtest maps it to one public alias after an accepted join comment.
Tabs share that binding, burst allowance and gift limit. Only that tester's
snapshot adds `self` (the alias, or `null` before join). No Access subject or
email belongs in game wire state. The optional unlinked `/host` has a separate
allowlisted Access check on every request/action. Only when enabled, current
participant emails are kept in memory for that host roster, never persisted or
included in game, capture, counts, records or logs. Unset/empty `GAME_HOST_EMAILS`
leaves the feature off with no pre-join email notice. Confirmed same-origin Remove
frees the selected game's participant across tabs; it does not ban or delete
records. See [limits and privacy](../HOSTING.md#run-a-pool-playtest).

On disconnect the browser disables input and retries after 1, 2, 4, 8 and
then 15 seconds, capped at 15. A new state frame resets the delay. Reconnect
gets the current snapshot, not a replay or a guaranteed resend of pending
commands. Render persistent effects from deadlines; suppress one-shot effects
on the initial frame. Access expiry may require an off-air sign-in and reload.

Room maps, timers, streak history, viewers and aliases are independent by
game. They are **not** separate processes or security sandboxes. Games run
as trusted code in the same Node process. All share the deployment, Access
policy and playtest switch. A restart clears all rooms, not saved records;
there is no room replication or automatic state recovery.

## Records and private moderation

[The records store](../server/records.ts) atomically replaces one bounded,
version-1 JSON file. It saves disclosed, enabled, completed human seasonal
results only: game, unverified chosen name, score/time fields, support flag
and finish time. It stores no email, Access identifier, device ID or IP.
Daily bests and Monday-based weekly lists use Türkiye calendar boundaries;
expired rows are reclaimed even without active rooms. Limits are 1 MiB and
5,000 rows. Missing, corrupt or unwritable storage leaves games available and
explicitly marks lists unavailable; initialization never overwrites a file.

Listing defaults on after a visible notice and one-tap off. Device choice is
remembered; transient ownership receipts permit removing only proven entries.
Names alone cannot authenticate older rows. The private records volume is
preserved on image-only upgrade and rollback. Compatibility with `5e3f408`
does not replace recurring backups, which remain an operator task. Saved names
are validated structurally, never against a changing moderation list. Its older
reader can reject ordinary names: rollback preserves the file and playable games,
but lists/new saves can be unavailable until the newer image is restored.

[The shared name filter](../server/name-filter.ts) applies a short Turkish/
English list and basic evasion normalization before admission in all four
games. It matches individual name parts and only joins adjacent one/two-letter
fragments; `amk` is a whole-part match and doubled slur consonants are preserved.
It gives an English Pool refusal or Turkish seasonal refusal.
Pool comments are deliberately unfiltered; this pre-beta safeguard is not a
general moderation system.

[The host controller](../server/host.ts) is a separate, unlinked `/host` surface.
Unset/empty `GAME_HOST_EMAILS` and every non-host return 404. Each request and
action checks the verified Access email, not a client claim. Current participant
emails are retained only in memory when enabled and delivered only to that
authorized roster; no player/capture/count/records/log payload receives them.
Same-origin, confirmed Remove disconnects all that person's tabs in one game
and frees their place, including Pool's seat/name. It does not ban accounts or
delete records; silent reconnect is stopped, explicit later joining is allowed.
The pre-join email notice appears only when enabled.

## Shared seasonal 3D

The scene remains the interface; DOM touch targets and accessible labels are
projected around game-owned geometry. [The world](../src/seasonal-world.ts)
provides a procedural jointed rig, grounded distance-driven gait and turns,
two-bone arm poses, instanced character meshes and explicit GPU cleanup.
[Motion helpers](../src/seasonal-motion.ts) keep gait and quality state separate
from scoring. The player's own character/car remains visible; identity labels
must clear faces, crowns and other controls.

[Shared effects](../src/seasonal-effects.ts) pool particles and generate opt-in
Web Audio cues. Cameras ease travel, doorways, lane changes and table reveals;
rewards follow authoritative state. Browser presentation time smooths movement,
while server phase, membership, deadlines and score remain authoritative.
Late snapshots must not skip an arrival animation or replay an ending.

Measured frame time reduces pixel ratio, shadow detail, particles and crowd
detail through quality steps. Hidden pages pause rendering/audio and reset
frame deltas on return; reduced motion uses calm equivalents. The target is
60 fps with a 30 fps desktop 4× CPU floor, not a phone guarantee. Bayram retains
its neighbourhood and anatomical right-hand greeting; Sıla shows real passes,
roadworks and earned roof presents; İftar lights lanterns before revealing
earned diners and a modest winner celebration. Pool is outside this 3D pass.

## Future LIVE input boundary

No platform listener, account integration or real gifting exists. A future
approved **server-side** adapter would need to authenticate the event source,
select a registered room, map a stable sender identity to a public handle,
validate input and deliver `Entry` values through the same expiry and publish
sequence. Keep a stable streak ID across updates, pass the cumulative streak
total and signal completion once. Do not expose studio commands, treat a
browser-supplied identity as authoritative, or put provider credentials in a
client bundle. The current `Entry` carries a name, not a provider identity.
