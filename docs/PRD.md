# LIVE game platform · Product requirements

**Goal:** let a creator rehearse audience-driven games in a browser, invite
testers into the same game and capture a clean portrait scene. Authors should
be able to add another game without rebuilding the host around Pool.

**Next:** [verify the operator rollout](#req-07), then [run a real shared-room
rehearsal](#req-08). The [open issues](https://github.com/Ercenk/videocastsandbox/issues?q=is%3Aissue+is%3Aopen)
hold the current tasks, dependencies and evidence. This PRD defines what counts
as success; it is not a second checklist.

## Users and boundaries

| Role | Desired outcome |
| --- | --- |
| Creator | Rehearse comments, gifts and a full room locally, then capture the game without the controls. |
| Invited tester | Join under a temporary public alias and see other players' actions in the same room. |
| Observer | Watch the current game without controlling it or seeing sign-in details. |
| Game author | Supply rules, state, visuals and optional audio in one folder and register one slug. |
| Operator | Publish all games on one protected origin and know what was actually deployed and verified. |

Pool is the only registered game. Gifts and coins are simulated. There is no
TikTok connection, payment flow, public broadcast, game picker or durable
session store. One process serves all rooms; **a restart clears every room**.
The local studio is never an internet-facing controller.

## Delivered in the repository

“Delivered” means published code with the linked verification history, **not**
a verified live rollout. The initial scaffold had operator-reported Access and
page-rendering observations only. Deployment of the phone and platform revisions
and a real multi-tester gift round trip remain unverified.

### REQ-01

**Local rehearsal and capture** · [#1](https://github.com/Ercenk/videocastsandbox/issues/1) · [Scaffold `203c647`](https://github.com/Ercenk/videocastsandbox/commit/203c647cc415019492d30f40d4b64482414a7a26)

Pool admits up to 80 distinct handles. Studio and 9:16 capture agree after
refresh or reconnect. Each completed streak triggers its [tier](../README.md#sundown--rooftop-pool-party)
once: 1–4 splash, 5–29 grant 20 seconds of VIP, 30–99 pop champagne and
100+ earn one 15-second DJ turn in arrival order. Intermediate updates and
duplicate finals add nothing. The top five use cumulative scores: four 25s
rank as 100 without a DJ turn.

### REQ-02

**Private play** · [#2](https://github.com/Ercenk/videocastsandbox/issues/2) · [Scaffold `203c647`](https://github.com/Ercenk/videocastsandbox/commit/203c647cc415019492d30f40d4b64482414a7a26)

Capture is always read-only; hosted play defaults off. Access protects pages
and WebSocket upgrades, and sockets close on expiry. With play enabled, each
approved person can reserve one case-insensitively unique alias per game
until restart. Tabs and reconnects restore it. Rate-limited comments and
preset gifts use that alias; other players never receive sign-in identities.
Hosted clients cannot select another sender, fill or reset the room.

### REQ-03

**Operator-controlled releases** · [#3](https://github.com/Ercenk/videocastsandbox/issues/3) · [Deployment command `203c647`](https://github.com/Ercenk/videocastsandbox/commit/203c647cc415019492d30f40d4b64482414a7a26)

The [update command](../HOSTING.md#update-an-existing-checkout) refuses an
unexpected origin, wrong branch, tracked edits or local-only commits. It
fast-forwards only, keeps the ignored environment file, validates Compose,
rebuilds and waits for health. Publication does not deploy automatically.

### REQ-04

**Phone play and stable links** · [#4](https://github.com/Ercenk/videocastsandbox/issues/4) · [Phone release `17ad689`](https://github.com/Ercenk/videocastsandbox/commit/17ad68909d48b05f6f646bbb046d1081e3ec4766)

`/pool/play` fills a portrait phone or centers one 9:16 game on desktop.
Overlay chat, the composer and four-gift sheet never require a side panel.
`/pool` stays clean. Hosted sockets use `/pool/party` with distinct modes.
Authenticated `/` and `/play` links redirect to the first registered game
with their queries preserved.

### REQ-05

**Independent games** · [#5](https://github.com/Ercenk/videocastsandbox/issues/5) · [Platform `5cc9837`](https://github.com/Ercenk/videocastsandbox/commit/5cc9837a262805ed8ad3dbc4ef9ebd945ab37fdb)

Copying the [starter](authoring.md) and adding one registry entry is sufficient.
Two games must not share aliases, scores, streaks, timers, viewers or resets.
Unknown games have no room. The hosted image includes registered server modules
but not the studio. The starter is a test example, not a published second game.

### REQ-06

**Traceable delivery** · [#6](https://github.com/Ercenk/videocastsandbox/issues/6) · [Contributor workflow](../AGENTS.md)

Every task links to a stable requirement and back. GitHub Issues retain the
acceptance checklist, evidence, scope changes and closure record. A reader
can distinguish code, local checks and hosted observations without guessing
from an issue's closed state.

## Next work and open decisions

The first two items are ordered. The others are decisions with separate
prerequisites, not committed releases or dates.

### REQ-07

**First: verify the rollout** · [#7](https://github.com/Ercenk/videocastsandbox/issues/7).
The operator records the deployed revision containing the platform, fallback,
health, sign-in gate, scoped capture connection and redirect results on the
existing host. A new domain is not required.

### REQ-08

**Then: prove shared play** · [#8](https://github.com/Ercenk/videocastsandbox/issues/8).
After [REQ-07](#req-07), two separately approved people and one capture window
must agree on players, effects, rankings and DJ order. Verify chat in both
tester views and alias recovery on reload. Record sanitized results on that
revision; synthetic sessions do not satisfy this requirement.

### REQ-09

**Which game comes next?** · [#9](https://github.com/Ercenk/videocastsandbox/issues/9).
Umre and Marathon are candidates, not selected specifications. Before building,
agree the audience, objective, loop, input rules, timing, spectator experience
and acceptance examples, or record why the decision is deferred.

### REQ-10

**Conditional: separate games domain** · [#10](https://github.com/Ercenk/videocastsandbox/issues/10).
Wait for owner registration. Then review a protected hosting and fallback plan
that keeps the current host available and leaves existing DNS and mail/MX
untouched. Planning does not authorize a cutover.

### REQ-11

**Later: is approved LIVE input available?** · [#11](https://github.com/Ercenk/videocastsandbox/issues/11).
Before any integration, establish permitted access and whether trusted events
can meet the [input contract](architecture.md#future-live-input-boundary).
Record evidence and a go, no-go or blocked decision. Stay simulated unless
access and implementation scope are separately approved.
