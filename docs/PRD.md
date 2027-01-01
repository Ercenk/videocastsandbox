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

Pool remains the first registered game. Three Turkish seasonal games are being
implemented for local and Access-protected private rehearsal under
[REQ-12](#req-12)–[REQ-15](#req-15). Gifts and coins are simulated. There is no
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
The approved December 31 decision selects Bayram Ziyareti, Sıla Yolu and
İftar Sofrası, implemented together because their authoritative-action and
round-lifecycle foundation overlaps. Umre and Marathon remain unselected;
the seasonal games replace neither their proposals nor Pool.
Implementation and evidence are tracked separately in
[#12](https://github.com/Ercenk/videocastsandbox/issues/12).

### REQ-10

**Protected games hostname** · [Original plan #10](https://github.com/Ercenk/videocastsandbox/issues/10)
· [Migration #13](https://github.com/Ercenk/videocastsandbox/issues/13).
The December 31 owner decision selects `games.ercenk.com` in the existing domain,
replacing only the earlier separate-domain registration prerequisite. Preserve
that superseded decision in #10. Coordinate the selected hostname through
whole-host Access, Tunnel/DNS, forwarded Host, TLS origin name and origin settings,
without weakening authentication, changing mail/MX or deploying unpublished games.
Reuse the running image. The owner's subsequent decision retires the former
hostname completely: its CNAME, Tunnel route and Access destination are removed,
not available for fallback or redirects. Earlier retention/reversion instructions
are superseded by this decision and remain only in #13's historical evidence.
The [hostname runbook](../HOSTING.md#hostname-only-migration) separates preparation
from an explicitly confirmed origin cutover. The same-image origin change is applied;
approved capture rendering/state, tester-page access and legacy redirects have
coordinator-observed browser evidence, but unapproved-account denial remains
unverified. Active/multi-person play remains separate under [REQ-08](#req-08).
Migration is not complete until
health, unchanged image identity, signed-out/unapproved denial, approved capture/play,
same-origin sockets and redirects are verified and recorded in #13.

### REQ-11

**Later: is approved LIVE input available?** · [#11](https://github.com/Ercenk/videocastsandbox/issues/11).
Before any integration, establish permitted access and whether trusted events
can meet the [input contract](architecture.md#future-live-input-boundary).
Record evidence and a go, no-go or blocked decision. Stay simulated unless
access and implementation scope are separately approved.

### REQ-12

**Turkish seasonal multiplayer foundation** · [#12](https://github.com/Ercenk/videocastsandbox/issues/12).
Add optional sender-bound structured actions, game-owned touch controls,
automatic ten-second lobbies, deterministic labelled computer players, bounded
isolated rooms and thirty-second reconnection. Keep capture read-only, Pool's
existing routes/protocol, the hosted play opt-in and all Access checks.
Name-only entry applies inside those approved boundaries, not public guest access.
Use Turkish copy, minimal in-memory first-party counters, preset sharing and
Deneme tokens without real money. No open chat, payments, worship or charity
claims. Every third completed round earns a free boost. Failed rounds refund
reserved boosts while the process remains alive; process restart still clears
all rooms and test balances. Public guest access and P1/P2 work remain deferred.

The first seasonal visual pass was rejected as form-like; its historical rule
checks do not imply visual acceptance. Replace it with three distinct, lit,
full-bleed illustrated worlds using Pool as the presentation reference.
Join, lobby, practice, play, doorway, results and sharing stay over the world
without page scrolling. Portrait phones fill the visible width and dynamic
height, with height-aware world composition rather than cropping or shrinking
a fixed frame. Supported visible portrait sizes are 320x568, 360x560, 360x640,
375x553, 375x667, 390x664, 390x844, 412x732 and 430x932. Keep the centred
desktop/tablet portrait frame and 1080x1920 capture unchanged. Clear notch/home
safe areas and the keyboard, retain state across browser-bar resizing, and show
"Telefonunu dik tut" in phone landscape without pausing the round or connection.
Compact gameplay drops the logo before reducing usable controls. Required
objects/targets stay inside the visible play area, at least 44x44 pixels with
clear spacing from neighbouring interactive targets and HUD. Non-interactive
labels, status text, messages and HUD readouts must not obscure one another,
including full trunks and expired boosted stoves. Sharing panels fit their
content and use each game's visual style. Visible text is at least 12px
and primary instructions about 16px. Preserve accessible pinch zoom outside
gesture controls and prevent unintended selection, scrolling and double-tap.
These are supported-layout requirements, not verified real-device claims.
Use direct scene-object controls,
distinct illustrated logos, a light timer/counter HUD, brief contextual cues,
accessible tap alternatives and reduced-motion support. Load Three lazily;
show an actionable Turkish message if WebGL is unavailable. Capture omits
interactive control overlays. Human/device visual acceptance remains separate
from local screenshots and automation.

First use includes a skippable, replayable Turkish scene-object practice before
joining: it neither joins a room nor changes a shared round or score. Explicitly
label shortened/paused instructional time. Show how to win before each round,
return contextual guidance after about four idle seconds in the first live round,
and visibly acknowledge accepted actions or explain refusals beside their objects.
Present only one instruction or action message at a time in a compact,
game-themed character speech bubble; show the practice goal only on its first
step, never cover the taught object, and keep the driving horizon visible.
Driving practice demonstrates an approaching automatic pickup and steering
around roadworks; cargo indicators must not cover lane controls.
Remember practice per game; the `?` control replays it. Replaying during an active
round must say that the real round continues. Verify an actual completed visit,
drive-through gift and seated guest by following only visible guidance, including
unaccelerated local rounds. A preview is ready only after server-side changes
have been restarted and verified through that running preview, not just a
disposable test server.

### REQ-13

**Bayram Ziyareti** · [#12](https://github.com/Ercenk/videocastsandbox/issues/12).
The approved P0 rules govern a three-minute visiting round with sixteen homes,
four delayed openings, equal-time accessible greetings, tea, six filled places
and up to twelve people. Visits, sweets and final-visit time determine the
ranking; show both titles. Provide private neighbourhood invitations and
preset playable greetings. Test boosts are pre-round only and server-limited.
The neighbourhood and adult-elder doorway are graphical scenes: houses,
extended hand, heart, tea glass and sweet tray are the controls. Results gather
at a podium with every player's visit/sweet totals still available. Computer
neighbours use different opening routes and deterministic, mixed-quality
7–13-visit plans; the human timing/scoring formulas remain unchanged.
Show the two greeting steps and a four-second readiness ring, then point to the
sweet tray to finish the visit. Closed homes explain when they open.

### REQ-14

**Sıla Yolu** · [#12](https://github.com/Ercenk/videocastsandbox/issues/12).
The approved P0 rules govern a maximum four-minute lane-driving round with equal
road events/wishes, eight filled cars, up to twenty players, trunk management,
weight/collision delays, component scoring and chosen-family welcome.
The private-family experience is deferred; shared room infrastructure may also
isolate local tests without claiming that P1 experience delivered.
Use the scoring formula rather than advertising an unverified perfect score.
Exhaustive trunk enumeration with a 150-second base and distinct wishes
supports the draft's 335–343 range. The fixed chocolate/toy/bicycle wishes
yield ideal scores of 338/386/346/396 for no support/rack/tea/both.
The combined +58 need not equal +48 + +8: the optimum trunk changes.
These are scoring bounds, not evidence that the actual road permits a perfect
collection run or that boosts satisfy the win-rate fairness target.
Present the road, cargo, family wish portraits and personalized homecoming
as a continuous scene; let the unobscured welcome precede compact results.
All eight default drivers must fit without clipped result rows. At full room
capacity, keep the player's own result visible outside any scrolling ranking.
Computer drivers follow varied, non-optimal cargo plans rather than clustering
near the scoring bound. Legal unboosted synthetic action schedules can beat
them; this is not a measured human win-rate claim.
The originally fixed plan selection is superseded by REQ-21's transparent,
round-fixed skill selection; the reachable bounds and scoring stay unchanged.
Driving into a present collects it automatically at authoritative car contact;
steer away to skip it. Humans and computer drivers use the same pickup rule.
Explain a present that does not fit the trunk without changing slots or points.
Cars represent live projected-score standing rather than decorative drift:
present points + wish points + arrivalPoints(actual or projected drive time).
Use the final ranking's arrival-time/Turkish-name tie-break, projecting arrival
until it is known; this converges exactly to the authoritative final score.
For players and capture, make place/field the visual focus with two compact
directional next-rival/follower gap chips. Keep projected points available to
screen readers rather than repeating them in the main view. Use a neutral
race-start sign until the first projected-score difference, then briefly
colour/pop place gains or losses, respecting reduced motion. Show city and
percentage on a thin stop strip with a car marker. Hide the driving hint after
two acknowledged lane changes. Cars ease past one another in their real lanes;
ties and twenty-car bunches must not pile up name tags. Announce nearby rival
pickups/wishes/roadworks and overtakes both ways, one rate-limited message at
a time, prioritizing the followed player's passes and direct neighbours.
Queued pass messages must not repeat an obsolete place; the live sign owns
the current rank.
At hometown, show cars crossing and parking in actual arrival order, then
the unobscured family welcome, then scores. Say explicitly that arriving first
is different from winning by points. These are presentation changes only;
retain scoring, timing, pickups, computer plans, transport and Access.
All three seasonal games suppress native touch tap highlights while retaining
visible keyboard focus.

### REQ-15

**İftar Sofrası** · [#12](https://github.com/Ercenk/videocastsandbox/issues/12).
The approved P0 rules govern three-minute cooking with two stoves, eight dishes,
fixed equal guests, complete-set seats, cold-food scoring and a 150-second
stove cutoff. Fill six tables, allow twelve people, calculate personal score
components and street total, and join all named tables after the lanterns light.
Show the joined feast uncovered before compact scores: complete seated figures
on both sides of one food-laden table, glowing lantern strings overhead.
Show all four component scores on every row as compact icons and numbers,
with accessible Turkish names: Yemek, Takım, Konuk, Sevilen yemek. Tooltips
alone do not satisfy touch access. Default rosters must fit without clipped
rows in all three games; larger rooms keep the player's own row outside the
scrolling ranking, with a visible scroll cue. Turkish names must retain clear
diacritics in every tag and ranking, and HUD counts must have readable contrast.
The 580 example requires 300 stove-seconds: two stoves occupied for the entire
150-second cooking window, with no interaction delay. It is an ideal bound,
not a validated human-playable or fairness claim. A third stove lasts 75 seconds.
Use recognisable dishes, live stoves, passing neighbours with favourite-dish
bubbles and a growing table against a golden-to-violet street skyline.
Tapping a dish uses a free stove automatically while preserving explicit stove
choice. Four visible course slots teach the soup, side, dessert and main-course
set; a refused guest highlights the missing course, and an early pot tap
explains its remaining cooking time.
Lanterns light and named tables join for results. Computer cooks have varied
menu sizes and reaction delays, without changing human cooking/scoring rules.

For all three games, device/4G readiness, TikTok/Chrome/Safari compatibility,
real invited-person play, cultural/legal review, fairness and launch metrics
remain operator/player checks. Local browser automation cannot satisfy them.

### REQ-16

**Join a live contest promptly** · [#12](https://github.com/Ercenk/videocastsandbox/issues/12)
· Depends on REQ-12 through REQ-15.
Within the existing Access-protected shared-play boundary, a newcomer enters a
round within fifteen seconds: reuse a same-game waiting room before creating
another when existing rounds are playing, showing results or full. Bound the
in-memory room registry, reclaim abandoned rooms after reconnect grace, and
explain capacity in Turkish. Reconnects and concurrent tabs retain one
participant binding in their assigned room. Private links never silently change
rooms: a late joiner watches a truthful countdown and joins the next round.
Default capture follows a deterministic active shared room, keeping its round
and results together; explicitly scoped capture stays isolated. No anonymous
hosted access, new accounts, origin changes or persistent identity storage.

### REQ-17

**One more round, by choice** · [#12](https://github.com/Ercenk/videocastsandbox/issues/12)
· Depends on REQ-16.
Keep results for about fifteen seconds with a large, truthful next-round
countdown and equally reachable "Hemen başla" and "Ara ver". Readiness belongs to
each person; only unanimous connected-human readiness can end results early.
Automatically continue eligible active people and queued private arrivals
together, preserving rivals. Someone with no gameplay input for a full round
does not automatically enter another; explain their pause and let them return.
A single ready action never resets everyone else's scores or results.
Scoring, round lengths and the thirty-second reconnect allowance are unchanged.

### REQ-18

**Honest live competition in every game** · [#12](https://github.com/Ercenk/videocastsandbox/issues/12)
· Depends on REQ-17.
Bayram and İftar show a prominent place, the next rival's gap and nearest
follower, using their exact final comparators. Announce real nearby overtakes and
significant actions one at a time, rate-limited and clear of controls. Show
truthful scene progress, such as a leader's crown or rival tables filling from
actual dishes and guests. Bayram's crown follows the real leader; İftar shows
the nearest rivals and leader on three compact tables, with only actually served
courses and seated guests. Hide crowded bot labels, never house controls.
Reuse Sıla's competition mechanisms where natural;
live final places must agree with the results, including ties and full rooms.

### REQ-19

**A tense, truthful ending** · [#12](https://github.com/Ercenk/videocastsandbox/issues/12)
· Depends on REQ-18.
In the final thirty seconds change lighting, timer and animation tempo, with
reduced-motion and screen-reader equivalents. Retain the unobscured homecoming
and joined banquet. Reveal results briefly from last to first with an immediate
skip, then show the actual winning/next-rival gap and one concrete improvement
derived from the completed round. Do not invent a near miss, claim an
unattainable improvement or change the game's scoring or duration.
The reveal lasts at most 2.4 seconds after the existing welcome, has an immediate
skip, and does not conceal the player's own score. Reduced motion opens the
scores directly after the welcome. One shared, resize-observed phone layout owns
results sizing: use two columns when needed for a complete default field, and
whole scrolling rows plus a pinned own row for larger fields.

### REQ-20

**Reasons to return without pressure** · [#12](https://github.com/Ercenk/videocastsandbox/issues/12)
· Depends on REQ-19.
Store personal bests per game and room-series history only on the current
device/session, using localStorage, with clear scope and no invented earlier
wins. Show "Yeni rekor!" for a genuine improvement and a reachable next goal
above the best, handling verified maxima honestly. Share "Rövanş iste" or
"Rekorumu geç" through the existing links. No persistent leaderboard, accounts,
new server-side personal history, random rewards, cash prizes, losing penalties,
guilt messages or in-round offers. Taking a break stays as easy as continuing.
An initial result is not falsely labelled a new record. Reloads and stale tabs
must not count a room win twice; exact score/time ties are draws in the local
human series, not wins awarded alphabetically. Keep only minimal score fields
and current-room human series, report unavailable/corrupt storage explicitly,
and accept the legitimate half-points from cooled dishes. Cooking goals stop
at demonstrated positive-reaction schedules (450 without the third stove,
565 with it), offering a repeat/mastery goal beyond those benchmarks rather
than advertising zero-delay formula bounds as human-achievable targets.

### REQ-21

**Fair opponents that improve between rounds** · [#12](https://github.com/Ercenk/videocastsandbox/issues/12)
· Depends on REQ-20.
Choose deterministic bot skill at round start from recent human results in that
room, within the existing human-reachable ranges, and visibly name the level.
Keep that level and each plan fixed for the entire round; newcomers receive a
beatable field. In-memory, unnamed room performance samples are used only for
this adaptation, not a personal leaderboard. Demonstrate a legal skilled human
win at every level; do not present scripted wins as measured human fairness.
All REQ-12 phone sizes, single-message guidance, Turkish text, accessibility,
reduced motion, Access protection and Pool isolation remain required.
Use the latest three unnamed active-human room-performance samples. Select
Acemi, Orta or Usta once at start; a first-time participant forces Acemi.
Idle-only rounds add no sample, and empty-room reuse discards the history.
Show the label only when computer opponents are actually present.
