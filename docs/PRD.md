# LIVE game platform · Product requirements

**Goal:** let a creator rehearse audience-driven games in a browser, invite
testers into the same game and capture a clean portrait scene. Authors should
be able to add another game without rebuilding the host around Pool.

**Start here:** [the pinned release/handover issue](https://github.com/Ercenk/videocastsandbox/issues/20)
records live state, reviewed releases and next work. The
[open issues](https://github.com/Ercenk/videocastsandbox/issues?q=is%3Aissue+is%3Aopen)
hold tasks, dependencies and evidence. This PRD defines success, not a second
checklist. [Operator checks](#req-07) and [real shared rehearsal](#req-08)
remain distinct from local automation.

## Users and boundaries

| Role | Desired outcome |
| --- | --- |
| Creator | Rehearse comments, gifts and a full room locally, then capture the game without the controls. |
| Invited tester | Join under a temporary public alias and see other players' actions in the same room. |
| Observer | Watch the current game without controlling it or seeing sign-in details. |
| Game author | Supply rules, state, visuals and optional audio in one folder and register one slug. |
| Operator | Publish all games on one protected origin and know what was actually deployed and verified. |

Pool remains the first registered game. The three Turkish seasonal games were
published for local and Access-protected private rehearsal under
[REQ-12](#req-12)–[REQ-15](#req-15); the protected home, records and quotas followed
in `5e3f408`. Gifts and coins are simulated. There is no TikTok connection,
payment flow, anonymous public access or durable session store. Disclosed
seasonal results use the separate [records store](#req-23). One process serves
all rooms; **a restart clears rooms, never saved records**.
The [game home page](#req-25) remains behind Access.
The local studio is never an internet-facing controller.

## Delivered in the repository

“Delivered” means published code with the linked verification history, **not**
a verified live rollout. The operator reported `5e3f408` live through Komodo;
the issues retain that evidence separately from publication. Real-device,
unapproved-account refusal and multi-tester gift round trips remain unverified.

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

Originally a checkout update command refused an unexpected origin, wrong branch,
tracked edits or local-only commits, then rebuilt and waited for health.
[REQ-07](#req-07) supersedes that command and automatic rollback with Komodo
image selection and manual digest rollback. Historical evidence remains on #3.
Publication does not deploy automatically.

### REQ-04

**Phone play and stable links** · [#4](https://github.com/Ercenk/videocastsandbox/issues/4) · [Phone release `17ad689`](https://github.com/Ercenk/videocastsandbox/commit/17ad68909d48b05f6f646bbb046d1081e3ec4766)

`/pool/play` fills a portrait phone or centers one 9:16 game on desktop.
Overlay chat, the composer and four-gift sheet never require a side panel.
`/pool` stays clean. Hosted sockets use `/pool/party` with distinct modes.
Originally, authenticated `/` and `/play` links redirected to the first registered
game with their queries preserved. [REQ-25](#req-25) supersedes only the root
redirect with a protected home page; `/play` still redirects with its query.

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
Komodo now owns Games releases. This supersedes the checkout-driven `deploy.sh`
and automatic rollback workflow, whose historical evidence remains on the issue.
Keep build, auto-update and webhooks off. Select the verified image digest behind
CI's `latest`, Save, then Deploy with default options. Preserve the records volume
and unchanged base Compose/environment for image-only releases. Rollback is manual
to the previous verified digest; interrupted operations require checking actual
running state first. Recurring backups remain pending. Follow the
[Komodo runbook](../HOSTING.md#update-an-existing-checkout); image publication is
not deployment permission.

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
Every elder has exactly two connected arms and offers the anatomical right
hand, on screen left when facing the player: bent elbow, fitted sleeve, palm
down and fingers together. The player's greeting hand is also right-handed.
Keep greeting targets stable, tea/tray/ring clear and the heart beside the
cardigan with a 44px target. Clear the walking message on arrival. Apply the
same pose in practice, capture and home artwork without changing timing or scores.

### REQ-14

**Sıla Yolu** · [#12](https://github.com/Ercenk/videocastsandbox/issues/12)
· Non-blocking pacing investigation: [#22](https://github.com/Ercenk/videocastsandbox/issues/22).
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
this adaptation, not an identity-backed leaderboard. REQ-23 separately adds
disclosed, opt-out lists of unverified chosen names. Demonstrate a legal skilled human
win at every level; do not present scripted wins as measured human fairness.
All REQ-12 phone sizes, single-message guidance, Turkish text, accessibility,
reduced motion, Access protection and Pool isolation remain required.
Use the latest three unnamed active-human room-performance samples. Select
Acemi, Orta or Usta once at start; a first-time participant forces Acemi.
Idle-only rounds add no sample, and empty-room reuse discards the history.
Show the label only when computer opponents are actually present.

### REQ-22

**Pool portrait play layout only** · [#14](https://github.com/Ercenk/videocastsandbox/issues/14).
Make `/pool/play` fill the visible width and dynamic height at all nine REQ-12
phone sizes. Keep composer, gifts, names and wall usable with safe areas and
keyboard height. Preserve Pool rules, gifts, desktop frame, studio and the
1080x1920 capture. Verify capture geometry/output against the released baseline.
Published in `5e3f408`; this is layout only, not a Pool 3D redesign.

### REQ-23

**Disclosed daily and weekly seasonal top lists** · [#14](https://github.com/Ercenk/videocastsandbox/issues/14)
· Depends on REQ-12's authoritative completed rounds.
Before first listing, plainly show that the chosen name and score appear in daily
and weekly lists, with an equally visible one-tap "Listede gösterme" beside it.
Listing defaults on after the notice; remember the choice on the device.
Returning remembered names must see the notice once too. The January 1 decision
supersedes the earlier unchecked opt-in design. Allow changing the choice from
the list screen without affecting play. Off removes only exact entries safely
tied to the connected participant using transient ownership proof; do not infer
ownership from an unverified name. Explain unmatched older entries honestly.
No new identifier is stored. Reject offensive names before they can be listed.

Store only game, chosen name, the actual comparator's score/time fields, whether
scoring support was used and finish time. No bots, aborted/unfinished rounds,
emails, Access subjects or their hashes, IPs or device IDs. Keep one best per
name/category/day and derive one best per name/category/week. Days reset at
midnight Türkiye time; weeks start Monday. Delete expired weekly entries,
including while no rooms are active. Separate boosted and unboosted standings.

Use a bounded atomic JSON file, at most 1 MiB / 5,000 rows, in one dedicated
volume writable by the runtime user while the container remains read-only.
Missing, corrupt, full or unwritable storage keeps games working and explicitly
marks lists unavailable; never silently recreate or wipe it. Document operator
initialization, private backup, image rollback and name removal. No replicas.
Show actual top-three characters on crowned podiums in each game's illustrated
world, score-unit icons, compact remaining rows and a fully pinned own row.
Keep the next person to beat, factual gap and reset time clear at all phone sizes.
Empty lists invite the first completed record,
never invented rivals. This supersedes REQ-20's device-only scope solely for
disclosed top-list results; device bests/series remain device-local.
Published in `5e3f408`. Local storage and browser checks do not satisfy real-phone
or operator acceptance; recurring backups remain open. REQ-29 supersedes the
initial name validation with the approved short shared filter.

### REQ-24

**Winner-focused seasonal results** · [#14](https://github.com/Ercenk/videocastsandbox/issues/14)
· Depends on REQ-19 and REQ-20.
Let the podium, family welcome and street banquet be the emotional focus.
Use one compact visual best/goal/series line, own result and one factual tip.
Show the full table only after a tap, with a clear return to the scene.
Preserve every İftar component (Yemek, Takım, Konuk, Sevilen yemek) and every
Sıla component (Hediye, Dilek, Varış), including accessible names and Turkish
diacritics. Keep computer names distinguishable at 320px. Full tables retain
whole scroll rows and pinned own results when necessary. REQ-12's phone sizes,
reduced motion and accessibility still apply.
Keep one records entry point. Group Deneme, private-room creation and invitation
behind one secondary control; Hemen başla and Ara ver remain equally prominent
and easy to tap.

### REQ-25

**Protected illustrated game home** · [#15](https://github.com/Ercenk/videocastsandbox/issues/15)
· Depends on REQ-04, REQ-05 and REQ-12.
After Access, `/` lists every registered game using its own metadata and original
pre-rendered artwork. Show the three Turkish seasonal games before Pool without
changing registry order. Each illustrated card has its logo, a brief goal and
honest round length, and opens that game's `/play` page. Label Pool as an
English-language party room without a timed race. No invented player counts.
Use lightweight stills rather than four running WebGL scenes; keep the initial
home payload below 400 kB with sharp 2x original gameplay stills. This supersedes
the initial soft-still 250 kB budget; preserve fast loading without four WebGL scenes.
The page may scroll vertically, but never horizontally.
Support all nine REQ-12 phone sizes, tablet and desktop, safe areas, 44px targets,
readable contrast, keyboard focus, screen-reader names and reduced motion.
Provide small home controls on seasonal join/lobby/results screens, never during
a round or in capture; Pool gets a play-bar control without covering its composer.
Preserve `/play` queries, scoped game/private-room/capture links, loopback-only
studio and unknown-path 404. This supersedes only REQ-04's root redirect.
The record podiums also need readable emphasis colours, clear crowns and centred
name plates; validate contrast for all visible text across phases.
Published in `5e3f408`. The user lifted the phone/quiet-room timing hold for this
friends-only pre-beta; real-phone checks remain open. Alien deployments performs
the operator release through Komodo. Existing records must be retained.

### REQ-26

**Verified immutable CI images, no automatic deployment** · [#16](https://github.com/Ercenk/videocastsandbox/issues/16)
· Depends on REQ-03 and REQ-05.
Pull requests and main pushes run dependency installation, tests and both builds.
Only green main pushes publish the same smoke-tested linux/amd64 image to GHCR,
under a full-commit tag with a digest, source/revision labels and automatic
provenance. Test node, read-only root, 256 MB / 1 CPU, 204 health, unsigned
HTTP/socket denials for every registered game, absent studio and exact runtime
source hashes. Keep default read-only permissions, publish-only package write,
full-SHA action pins and concurrency. Never expose production configuration or
contact the deployment host/controller. Edge and real-phone suites remain local.
After tests, image smoke checks, immutable-tag publication and provenance succeed,
copy that same manifest digest to `latest`, without rebuilding. Serialize promotion
and recheck the live main tip immediately before writing; older/re-run jobs leave
the alias unchanged. Failed/cancelled verification or publication never promotes.
The immutable digest remains the manual rollback reference.
The first latest promotion was a separate CI-only revision, `3f9c502`.
Image publication is not rollout permission. Digest-selected release/rollback
and idempotent record-volume initialization remain deliberate operator steps.

### REQ-27

**Per-game quotas and honest available places** · [#17](https://github.com/Ercenk/videocastsandbox/issues/17)
· Depends on REQ-21, REQ-23 and REQ-25.
Set a validated maximum of real people across all shared/private rooms in one
editable table: Bayram 60, İftar 60, Sıla 60, Pool 80. Room sizes stay
12/12/20/80. Count one identity per game across tabs, waiting, playing, watching
and break; preserve the existing 30-second reconnect reservation. Pool seats
remain reserved until restart. Bots/captures never count. Admission is atomic;
current holders survive reconnect/rematch/moves. Retain a bounded room safety
cap large enough for staggered one-human rooms, rather than allowing one game
to starve another's quota. Measure the complete local image with all quotas
at once under 256 MB / 1 CPU, including nearly-empty-room stress; report
insufficient capacity, never quietly lower the numbers.
Protected `/availability` returns only game/quota/taken. Home and join show
free places with a meter, `Dolu` at zero, and no guessed count on failure.
Poll every few seconds, pause hidden tabs, and allow a full game to open:
after a refused join, retry when space opens without a page reload. Retain
Turkish text, nine phone sizes, isolation and existing Access protections.
The current quotas permit a bounded 183-room directory plus Pool's singleton
(184 total), with per-game allocation safeguards. This supersedes the old
shared 96-room cap, which could starve a game through nearly-empty private rooms.

### REQ-28

**Livelier seasonal 3D, without gameplay changes** · [#18](https://github.com/Ercenk/videocastsandbox/issues/18)
· Depends on REQ-13, REQ-16, REQ-19 and REQ-24.
All three seasonal games require six improvements: a shared jointed character,
restrained camera movement, animated rewards, one standout moment, player-enabled
generated sound, and richer light/depth. Build Bayram to finished quality first
and inspect before/after recordings before the Sıla and İftar handoff.
Characters walk/run with grounded feet and turn toward travel; use idle, wave,
clap, hug, sit and carry poses for players, elders, guests and family.
Keep exactly two elder arms, the offered anatomical right hand and the player's
right hand. Centre Bayram's progress ring around the offered hand.
Ease into and away from Bayram's doorway, follow/lean on Sıla lane changes, pull
back along İftar's long table, and briefly push in on winners. Never move targets
while a player is tapping or swiping. Rewards follow authoritative state only:
sweets arc into the bag, presents bounce onto the roof, completed sets light the
table, overtakes read as overtakes, and winners receive confetti.
Bayram gets daytime confetti/decorative fireworks over the square, Sıla a sunset
arrival, and İftar sequential street lanterns. Sound starts off and requires
player activation: generated doorbell, sizzle, horn, pickup and win cues only;
no religious audio. Use soft contact shadows, richer key/rim light and gentle
wind in bunting/trees, without heavy bloom or realism.
Aim for steady 60 fps and a 30 fps floor with 4x CPU throttling. Measured frame
time drives automatic pixel-ratio, shadow, particle and crowd-detail steps.
Pause hidden pages; provide calm reduced-motion equivalents. Check draw calls,
repeated-round memory and bundle growth, and report unmet budgets rather than
silently dropping effects or claiming real-phone performance.
Iterate at 320x568, 390x844 and 430x932; run all suites/nine sizes once per release.
Use real-time rounds only if rules/timing change. Keep Pool, scoring and Access
unchanged. This requires review before publication and remains separate from
operator deployment; it was not part of `5e3f408`.
Match all eight Bayram elders' named identities, keep the moving player visible,
retain the neighbourhood at the podium and cluster the cheering crowd loosely.
Sıla's drive must visibly roll/lean on lane changes, show wheel movement and light
dust, jolt on actual roadworks, highlight real overtakes in both directions and
fly earned presents from road to roof. Build sunset before arrival; keep the
winner caption fixed and clear of faces/crowns. İftar lights its lanterns calmly
before revealing the earned guests and players along the joined table, then adds
a smaller winner celebration. Use crisp dish labels and visible stove-to-table
serving/set reactions. Final Sıla/İftar clips come from actual accelerated
server rounds with normal participant fields, not hand-set outcomes.

### REQ-29

**Simple private pre-beta moderation** · [#19](https://github.com/Ercenk/videocastsandbox/issues/19)
· Depends on REQ-27.
Use one short shared Turkish/English server-side rude-name list for all four
games, with basic case/accent/look-alike/separator/repetition evasion handling,
including `fck`. Accept ordinary Turkish names/words and ask politely for another
name in each game's language. Pool comments remain outside this change.

An unlinked, plain Turkish `/host` shows current handle, verified sign-in email,
game and status, with one confirmed Remove. Check verified Access email against
`GAME_HOST_EMAILS` server-side on every request/action; unset, empty and non-host
access return 404. Keep emails only in memory for current participants, never in
player/capture/count/records/log payloads. Show a short pre-join disclosure only
when enabled, English for Pool and Turkish for the seasonal games.
Same-origin, idempotent removal frees the selected game's place and all tabs,
including Pool's reserved seat/name, without harming other round/results state.
Prevent host self-removal and silent reconnect/reacquisition; later explicit
joining is allowed. No block/unblock, history or top-list deletion.

Ship off by default, compatible with the existing production Compose/environment.
The repository's optional empty-default Compose mapping and a private allowlist
are a later separate configuration step. Never publish addresses. Keep saved
records and their version-1 format compatible with `5e3f408` in both directions.
This is the same reviewed local batch as REQ-28, not authorization to deploy.

### REQ-30

**Portable public pre-beta handover and design bar** · [#20](https://github.com/Ercenk/videocastsandbox/issues/20)
· Depends on REQ-06, REQ-07, REQ-26, REQ-28 and REQ-29.
A fresh clone and GitHub Issues must be enough to continue on another machine.
README documents Node, dependency installation, development, tests, both builds,
installed-browser requirements and the chosen private records path. Architecture
documents isolated rooms, quotas, records, host/name filtering and shared
characters/effects/quality. HOSTING documents Komodo, latest and digest rollback.
One pinned state-only issue links current live/publication/next state and the
other issues without duplicating their checklists. Check only evidenced criteria,
preserve history, and keep unmet work explicitly open. Retain a few sanitized
review images/clips durably; session-local files are not handover evidence.

The scene is the interface, not a form or text board with decoration. Design for
portrait phones first, one contextual message, a discoverable next action,
real live competition and quick voluntary rematches. Use natural Turkish and
customs such as anatomical right-hand el öpme; make motion and earned rewards
visible without explaining them. Reduced motion stays calm. No chance prizes,
pressure tactics, spiritual claims, real charity claims or real-money offers.

This is friends-only pre-beta. Restarts and clearing Pool are acceptable;
saved seasonal records must never be deleted. Quotas remain 60/60/60/80.
Listing remains disclosed/default-on with one-tap off. Access stays the sign-in
boundary; Authentik is planned as an extra Access login method with no app change.
The optional host page ships off; enabling it is a separate private config step.
Run affected three-size checks while iterating, full suites/all nine sizes once
per release, and real-time rounds only when timing or rules change.

Only `games.ercenk.com` is current. Alien deployments releases through Komodo;
the checkout script is retired. A green reviewed main push moves `latest`, not
the live app; rollback uses a verified digest. Do not publish real emails,
player names, account/tunnel/audience identifiers, host paths or private source
PRD strategy/legal material. Private `docs/games/` remains unpublished.
After the approved push, rehearse the documented tests, both builds and preview
from a disposable fresh main clone; remove it and report machine-only assumptions.
Real-phone performance, actual unapproved-account refusal, recurring backups,
Pool's retained seats/unfiltered comments/non-3D scene and older external
integration/rehearsal issues remain explicit open boundaries.

### REQ-31

**Portrait-first presentation for every game** · Standing product requirement.
Applies to every current and future game, **including Pool**, not just seasonal
games or one release. Extends [REQ-04](#req-04), [REQ-12](#req-12) and
[REQ-22](#req-22) without changing rules, timing, admission or capture permissions.

Phones held in portrait are the primary layout. Play, practice, lobby/join,
results, top lists and game-home/host screens must remain usable one-handed at
320x568, 360x560, 360x640, 375x553, 375x667, 390x664, 390x844, 412x732 and
430x932 visible CSS-pixel sizes. Fill the available phone width and dynamic
height edge-to-edge; compose for the actual viewport rather than crop or shrink
a fixed 9:16 scene. Keep essential content and controls clear of notch/home
safe areas, browser bars and the keyboard. Preserve state through resizing.
Game screens need no page scrolling; home/host lists may scroll vertically,
and longer rankings/forms may scroll internally without hiding essential
actions or the player's own result. Never require horizontal scrolling.

Interactive targets are at least 44x44 CSS pixels with clear separation;
visible text is at least 12px and input text at least 16px. Keep primary actions
reachable and readable without zooming. In phone landscape show
**"Telefonunu dik tut"** without disconnecting, resetting or pausing the round;
returning to portrait restores the current state. Desktop/tablet game views
use a centred portrait frame. Capture remains a clean, read-only **9:16**
scene, including the existing 1080x1920 output, without player/host overlays.

Check affected flows at 320x568, 390x844 and 430x932 during iteration; run all
nine sizes and the full applicable suites once per release. Follow the
[authoring gate and existing checks](authoring.md#portrait-readiness-gate).
Local geometry/screenshots do not establish real-phone or operator acceptance.

**Coverage is not universal compliance:** Pool's published play-only layout is
tracked by [#14](https://github.com/Ercenk/videocastsandbox/issues/14) and REQ-22;
it does not prove this broader requirement, including landscape guidance and
all-nine coverage of every applicable screen. The remaining Pool/starter gaps
are tracked in [#21](https://github.com/Ercenk/videocastsandbox/issues/21);
do not reopen completed delivery claims as if they were new
evidence. The unregistered starter needs its copied game's layout verification
before registration; shared-shell/host coverage must be checked separately.
This requirement and the current local batch are not deployed evidence:
operator-reported live remains `5e3f408`; `3f9c502` is the CI-only latest revision.
