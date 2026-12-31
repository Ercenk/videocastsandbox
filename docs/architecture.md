# How a LIVE room works

[Start here](../README.md) · [Write a game](authoring.md) · [Operate the host](../HOSTING.md)

**The server decides what happened; the browser draws it.** One server
process creates one room per registered game. A capture window and a tester
see the same game when connected to the same host and slug. A local studio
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

Locally, `/`, `/?capture` and the legacy `/party` socket select the first
game. Hosted `/` and `/play` are authenticated HTTP 302 redirects to the
first game's capture and tester pages, retaining the query string. There is
no hosted `/party` alias. Hosted sockets accept only the exact mode suffix
shown above, not additional query fields. A page query does not grant writes.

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
email belongs in the wire state. See [limits and privacy](../HOSTING.md#run-a-pool-playtest).

On disconnect the browser disables input and retries after 1, 2, 4, 8 and
then 15 seconds, capped at 15. A new state frame resets the delay. Reconnect
gets the current snapshot, not a replay or a guaranteed resend of pending
commands. Render persistent effects from deadlines; suppress one-shot effects
on the initial frame. Access expiry may require an off-air sign-in and reload.

Room maps, timers, streak history, viewers and aliases are independent by
game. They are **not** separate processes or security sandboxes. Games run
as trusted code in the same Node process. All share the deployment, Access
policy and playtest switch. A restart clears all rooms; there is no durable
store, replication or automatic state recovery.

## Future LIVE input boundary

No platform listener, account integration or real gifting exists. A future
approved **server-side** adapter would need to authenticate the event source,
select a registered room, map a stable sender identity to a public handle,
validate input and deliver `Entry` values through the same expiry and publish
sequence. Keep a stable streak ID across updates, pass the cumulative streak
total and signal completion once. Do not expose studio commands, treat a
browser-supplied identity as authoritative, or put provider credentials in a
client bundle. The current `Entry` carries a name, not a provider identity.
