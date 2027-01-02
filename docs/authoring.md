# Add a game: Signal

[Start here](../README.md) · [Architecture](architecture.md) · [Publishing](../HOSTING.md#publish-another-game)

Signal is a worked example, **not a registered game**. It has a 12-player
team meter instead of avatars or a leaderboard. It demonstrates a different
join word, two gift presets, team progress, a timed glow and a renderer that
needs neither Three.js nor sound.

## Portrait readiness gate

[REQ-31](PRD.md#req-31) is the standing requirement for every game, Pool included.
A copied game is **not ready to register** until every applicable play, practice,
join/lobby, results and list screen meets it, including its shared home/host
integration. Registration below is the final integration step, not a waiver.

Design for phones held in portrait at these visible CSS-pixel sizes:
**320x568, 360x560, 360x640, 375x553, 375x667, 390x664, 390x844, 412x732,
430x932**. Fill the available width/dynamic height, clear safe areas and browser
bars, and keep essential actions usable one-handed with the keyboard open.
Use targets at least **44x44px**, visible text at least **12px**, and input text
at least **16px**. Preserve state on resize; keep gameplay free of page scrolling,
with bounded internal scrolling for long forms/rankings. Home/host lists may
scroll vertically. Phone landscape must show **"Telefonunu dik tut"** without
losing the connection or pausing/resetting play. Desktop/tablet game views keep
a centred portrait frame; read-only capture stays **9:16**, including 1080x1920,
without interactive overlays.

The starter's scene CSS reserves space for shared play controls, respects safe
insets and bounds text sizing. It does not supply practice, results or top lists,
or independently implement the shared shell's viewport/landscape handling.
Neither its rule test nor copying it proves portrait readiness. Remaining
Pool/starter gaps are tracked in
[#21](https://github.com/Ercenk/videocastsandbox/issues/21). Check those behaviours
in your actual integration; do not register first and defer layout.

During iteration, check affected flows at **320x568, 390x844 and 430x932**.
Once per release, run **all nine** sizes and the full applicable suites, not
after every fix. Existing commands from the repository root include:

```powershell
node --test tests/starter.test.ts tests/room.test.ts tests/play.test.ts
npm test
npm run build
npm run build:hosted
$env:PORTRAIT_MATRIX = '1'
node tests/home-browser.mjs
node tests/availability-browser.mjs
node tests/seasonal-browser.mjs
node tests/first-play-browser.mjs
Remove-Item Env:\PORTRAIT_MATRIX
node tests/records-browser.mjs
node tests/host-browser.mjs
node tests/browser.mjs
node tests/playtest.mjs
```

Build before the disposable browser checks; `first-play-browser.mjs` instead
needs the current local preview running, restarted after server-rule changes.
The full commands use Node 24+ and installed Edge as documented in
[README checks](../README.md#checks). Matrix support above covers existing home,
availability and seasonal/first-play scenarios, **not every screen of Pool or
a new slug**. Records/host and Pool smoke checks are not an all-nine compliance
guarantee. Verify uncovered screens in the copied game and record gaps, including
rotation, safe areas, browser-bar/keyboard resizing and clean capture. Real-time
full rounds are needed when timing/rules change. Local desktop automation is
neither real-device acceptance nor publication/deployment evidence.

## Copy, register and play

1. From the repository root, install dependencies with `npm ci` on Node 24+.
   Keep the starter's `home.ts` alongside your game-owned logo and lightweight
   original scene artwork. The protected selector reads this metadata for every
   registered slug; no separate card registration is needed. Use a Turkish goal
   and an honest duration/language, and do not start WebGL from home metadata.
   Stop the local server before changing the registry. Choose a new folder
   name that does not already exist. Copy the entire [starter](../templates/starter):

   ```powershell
   Copy-Item -Recurse .\templates\starter .\games\signal
   ```

   Or, on Linux or macOS:

   ```sh
   cp -R templates/starter games/signal
   ```

2. Once the [portrait readiness gate](#portrait-readiness-gate) is satisfied,
   change the `slugs` declaration in [games/registry.ts](../games/registry.ts)
   to the following, leaving the validation below it intact:

   ```ts
   export const slugs = ['pool', 'signal']
   ```

   A slug must match `^[a-z][a-z0-9-]*$`, be unique and not be `play`.
   Keep Pool first to preserve the existing default links. The folder name,
   not the display title, determines the route. No host, Docker, DNS or
   router edit is needed for this example.

3. Run `npm run dev`. Open `http://127.0.0.1:5173/signal/studio`. Use a
   handle such as `Glow`, send a comment and choose **Open capture**. The
   second window should be `/signal`, with no inputs. The local studio
   accepts any valid comment; the hosted join word is `light`.
4. Send **Bolt** (12 coins) and **Spark** (3). Expect a total of 6, not 15.
   The number glows for one second after the latest pulse, then dims without
   losing points. At 10 units a full charge is counted; the meter shows the
   remainder. The studio also accepts custom totals: the example awards
   five units for a streak of at least 12 and one otherwise.

## Replace the example mechanics

Keep the [shared TypeScript interfaces](../src/protocol.ts) as the contract.
Use the same state subtype `S` for the server and client. The starter files
below are working implementations, not names to add to the shared host.

### Shared data

[shared.ts](../templates/starter/shared.ts) exports `meta` and `MeterState`.
`GameMeta` has `title`, `brand`, numeric `capacity`, `join` and `gifts`.
`join` contains `word`, `title`, `button` and `chat`. Each gift has `label`,
numeric `coins`, `hint` and CSS `tint`. Use distinct positive integer totals:
the hosted command identifies a preset by **amount**, not label or array index.
Keep the file safe for both Node and the browser.

`S extends Snapshot` requires `{ type: 'state', now, count, feed }`. Each
`Activity` is `{ id, at, name, action, text, coins }`. Use unique activity IDs,
server timestamps in Unix milliseconds and a bounded newest-first feed. Both
examples keep 15 entries. Signal adds `total`, `litUntil` and `scores`; compare
[Pool's public data](../games/pool/shared.ts). Return JSON-safe values, not
live maps or private keys. Reserve `self` for the host.

### Authoritative rules

[server.ts](../templates/starter/server.ts) default-exports a `GameDefinition<S>`
with `meta` and `createRoom(mode: 'studio' | 'hosted'): GameRoom<S>`. Allocate
mutable state inside each room, never in a module singleton.

| `GameRoom<S>` member | Required behavior |
| --- | --- |
| `readonly size: number` | Return the current player count, consistent with `snapshot(now).count` and `meta.capacity`. |
| `has(name): boolean` | Match aliases case-insensitively. The host checks this before assigning a handle. |
| `join(name, now): void` | Admit a new player up to capacity; repeated names do not consume seats. Studio fill calls this directly with synthetic names until capacity is reached. |
| `receive(entry, now): boolean` | Accept normalized comments and gifts. A successful first join comment must create the player and return `true`. Return `false` for ignored updates. Throw [`InputError`](../server/input.ts) on a rejected action before awarding points or consuming its ID. |
| `nextDeadline(): number \| undefined` | Return the earliest absolute Unix millisecond deadline, or `undefined` when idle. Never return a relative duration. |
| `expire(now): boolean` | Advance every due effect, even if called late. Clear or advance elapsed deadlines so the host does not schedule them repeatedly. Return whether public state changed. |
| `snapshot(now): S` | Construct the full public state, including players' visible scores and any active time bounds needed for refresh. |

`Entry` is a comment with `name` and `text`, or a gift with `name`, `streakId`,
`coins` and `final`, discriminated by `type`. The game, not the browser, owns
deduplication. Signal ignores nonfinal gifts and remembers the combination of
lowercase handle and completed streak ID. A different player may use the same
ID. Repeating an accepted ID must not add points or extend the glow.

Optional [studio.ts](../games/pool/studio.ts) default-exports
`(room: GameRoom, now: number) => void` for rehearsal seeds. The local wrapper
expires old effects after seeding; reset creates a fresh room **without** rerunning
the seed. Hosted mode does not load this file.

### Browser

[client.ts](../templates/starter/client.ts) default-exports a `GameClient<S>`:

| Member | Purpose |
| --- | --- |
| `meta`, `icon`, `giftIcon(index): string` | Reuse shared metadata and supply the brand image URL and zero-based preset image URLs. |
| `score(state, name): number` | Return the public score for the current tester. Signal reads `scores[name]`, not the total team charge. |
| `mount(root: HTMLElement): (state: S, initial: boolean) => void` | Build the game's DOM or canvas in the supplied scene and return the update function. `initial` marks the first snapshot of **each connection**. |
| `toggleSound?(): Promise<boolean>` | Optional user-activated sound toggle returning the new enabled state. Omit it for silent games. |

Import [CSS](../templates/starter/style.css) and [art](../templates/starter/signal.svg)
from the client. Scope styles to the game, leave room for the phone overlay
and use text nodes for user input. The host owns chat, controls, connection
status and the gift sheet. Do not start a second socket or drive scoring from
animation frames. [Pool's client](../games/pool/client.ts) shows a larger
renderer with separate HUD, animation and audio files.

**Packaging constraint:** the [image build](../Dockerfile) copies only
`server.ts` and `shared.ts` per registered game into the Node runtime. Keep
server-side game logic there; an extra imported server helper will not ship
automatically. Node runs TypeScript directly, so use erasable syntax and
explicit `.ts` imports. Vite bundles browser imports separately. The hosted
asset server supports the extensions in [server/hosted.ts](../server/hosted.ts);
do not assume other media types or arbitrary asset subdirectories are served.

### Optional direct-action games

The seasonal Three.js clients share `createWorld` in `src/seasonal-world.ts`.
Use `animateCharacter` for distance-driven jointed poses, `interacting` to
freeze camera changes during pointer or keyboard input, and `celebrateAt`
for pooled cosmetic rewards. Sound starts off and requires its visible
player toggle; hide that control in capture views. Rendering pauses on
hidden pages, respects reduced motion and reduces detail from measured
frame time. None of these helpers may award points or alter round deadlines.
Interpolate travel on each render frame from the last presentation timestamp;
the shell's 250 ms updates are not animation frames. Keep input timers on their
authoritative clock and retain turn headings between position updates.
Project all world-attached touch targets from the same current camera/frame;
mixing resize-only and per-frame coordinates makes their separation drift.
Hold target positions during active input and check spacing after camera changes.
Dispose instanced meshes as well as geometries, materials and the renderer;
zero geometry/texture counters alone do not prove instance buffers were freed.
Destructure constructors directly from the awaited Three import, then pass
only those constructors to effect helpers. Retaining a namespace alias can
prevent Vite from excluding unused exports from the lazy Three bundle.

The seasonal games demonstrate `meta.direct: true`, optional
`GameRoom.act(name, action, now)` and `GameClient.mount(root, controls)`.
The shared shell supplies sender-bound `controls.send(action)`, `self()` and
`capture`; do not open a second socket or accept a name inside an action.
Keep authoritative rule validation in `act`, including integer indices, phase,
deadlines and one-use limits. The common seasonal room implements private
participant bindings, reconnect, lobby, round and Deneme lifecycle.
Its `participant()` returns a server-private stable object, never wire identity.
The directory also needs `admission(name?)` to expose capacity, phase, current
and next start deadlines, and queued membership. The common seasonal room
supplies this and queued-person `transfer()`; keep stable participant bindings
when adding a custom direct game.

Shared runtime support lives in explicitly allowlisted `server/seasonal.ts`
and `server/sessions.ts`, with `server/seasonal-socket.ts` shared by local and
protected hosted transport; `src/seasonal.ts` is copied into the runtime too.
Per-game packaging still includes only `server.ts` and `shared.ts`. Adding
another server helper requires updating `.dockerignore` and the Docker
runtime copy rules as appropriate and checking an actual built-image import.

## Verify two games

Run focused checks from the root. These exercise the original template with
an injected registry and do **not** enable it on the real service.

```sh
node --test tests/starter.test.ts tests/room.test.ts tests/play.test.ts
node --test tests/transport.test.ts tests/hosted.test.ts
```

The [starter test](../tests/starter.test.ts) covers deduplication and renewed
deadlines. [Transport tests](../tests/transport.test.ts) separate studio
controls and captures. [Hosted tests](../tests/hosted.test.ts) check unknown
games, access, expiry, independent aliases, limits, scores, streaks, viewers
and timers. Add tests for your actual rules, especially timing boundaries.

With the copied `signal` registered, check the actual browser wiring too:

1. Open `/pool/studio`, `/pool`, `/signal/studio` and `/signal` on the local
   origin. Use the same name in both studios. A Bolt must affect only Signal;
   a Pool DJ turn must not appear in Signal.
2. Fill Signal to 12, then reset it. Pool's count and DJ queue must not change.
   Reload each capture; check that current state returns without replaying a
   one-shot event. An unregistered `/<slug>/studio` should return 404.
3. Run the [full checks](../README.md#checks). The browser scripts are Pool
   scenarios, not automatic coverage of a new game. Verify your gift menu,
   scores and join word separately. Check packaging before publishing a game
   with new imports:

   ```sh
   docker build -t live-games-check .
   ```

To keep this a rehearsal, remove the temporary slug and example copy before
publication. For a real game, publish its folder and registry entry together,
then follow the [operator runbook](../HOSTING.md#publish-another-game).
