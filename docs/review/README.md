# Seasonal 3D review evidence

The acceptance checklist lives only on [#18](https://github.com/Ercenk/videocastsandbox/issues/18).
This page preserves sanitized visual evidence for a fresh clone; it is not a
second task list or proof of deployment. The six improvements appear in each
game:

| Improvement | Bayram | Sıla | İftar |
| --- | --- | --- | --- |
| Jointed characters | Grounded walking, right-hand greeting, waving winner and staggered cheering crowd | Driver/family poses and arrival hug | Walking/carrying guests, seated diners and plate-passing |
| Camera | Close street travel and continuous door approach/return | Visible lane sway, body roll and overtake kick; arrival approach | Stove/table framing and joined-table reveal |
| Earned rewards | Sweets arc into the bag | Actual pickups fly from road to roof; actual gain/loss bursts | Plate travels from stove to table; completed sets glow and guests react |
| Standout moment | Crown, upper-screen bursts/confetti and retained festive neighbourhood | Gradual sunset, hometown and personalized family welcome | Lanterns first, earned banquet second, modest winner celebration last |
| Player-enabled sound | Generated door/greeting/reward/winner cues | Generated lane/pickup/horn/winner cues | Generated cooking/serving/set/winner cues |
| Light and depth | Soft contact shadows, key/rim light, trees/bunting and foreground crowd | Road movement, rotating wheels/dust, sunset and grounded family | Golden-to-violet street, soft shadows and warm sequential lanterns |

## Clips and stills

All clips present movement at **1× real speed** with player-enabled generated
audio. The chosen human labels are generic `Sen` or `Misafir`; computer labels
are `Bilgisayar`. No real identities, emails or private records appear.
Compression preserves the full video timeline and copies the audio stream;
it does not accelerate or cut the endings.

### Bayram Ziyareti

[Watch Bayram](bayram-round.webm) · [Inspect the square](bayram-square.png)

This is a **synthetic visual sequence**, not an authoritative completed round.
It demonstrates street travel, doorway/greeting, sweets and the festive square.
The current clip was re-recorded after the foreground-depth and elder fixes;
its complete 28.92-second timeline and audio are retained. Named-elder identity, hand anatomy,
target alignment, visibility and phone layouts have separate focused tests.

![Bayram's crowned winner and festive neighbourhood](bayram-square.png)

### Sıla Yolu

[Watch Sıla](sila-round.webm) · [Inspect the welcome](sila-welcome.png)

This uses the actual local transport and normal field of one human plus seven
computer drivers. Only the fixture's server clock is accelerated; outcomes are
not hand-set. The captured round includes 31 lane changes, six route stops,
real gain/loss bursts, six presents and two roadworks penalties totalling six
seconds. The authoritative captured score is 325, not a claimed perfect score.
The full video timeline is 53.64 seconds. Automated-input reruns can differ.

![Sıla's unobscured winner and family welcome](sila-welcome.png)

### İftar Sofrası

[Watch İftar](iftar-round.webm) · [Inspect the table](iftar-table.png)

This uses actual room actions/scoring and the normal one-human/five-computer
field in an isolated HTTP fixture, **not production transport**. Its server
clock is accelerated 10×; presentation is 1×. Six participants and their 24
earned guests become 30 diners, derived from authoritative state, not invented
scores. Lanterns light before the joined banquet and small celebration.

The earlier blank scene/replayed ending was caused by the **old recording
harness** explicitly removing/remounting the canvas and rewinding synthetic
results→play→results. It was not a captured real round snapshot. The actual
fixture records one world mount, no world gaps, one results transition and a
frozen results clock; resize/phase regressions are checked separately.

![İftar's earned joined street table](iftar-table.png)

## Final portrait review

[320×568](portrait-320x568.jpg) · [390×844](portrait-390x844.jpg) ·
[430×932](portrait-430x932.jpg) · [All eight named elders](bayram-elders.jpg)

These are current native-shell synthetic snapshots, not real-phone or scoring
evidence. The Sıla name `İpek Yolcu` is deliberately synthetic: the welcome uses
the actual self participant's name, not a hard-coded `Sen`. Clips for Sıla and
İftar precede the last narrow HUD/progress polish; the sheets show final layout.

The review exposed checks that were too narrow. Whole moving model bounds and
mutual model depth now complement centre checks. Every selectable house's
complete tap area and marker is checked against the timer/score/message/sound/help
surfaces. During travel only the selected marker remains; all sixteen return
when the player can choose again. Camera framing keeps that destination below
the message and above footer controls. Clearing town depth once before the
foreground character pass preserves body/bag/halo depth, instead of letting a
later disc draw over the legs.

Nermin and Ayten now have prominent shoulder-length hair/bun, and all four
women wear skirts. Covered upper/lower leg meshes are hidden for skirted
variants through movement and appearance changes; feet and male trousers remain.
The old rear hair intersected the head and could disappear
at narrow projection; front/top hair removes that ambiguity. Float32 instance
colours also prevented exact sleeve recolouring; tolerance keeps sleeves with
each changed elder. Actual door names and selected-house variants are checked
for all eight figures, without changing the offered right hand.

Bayram's broad result-button rule incorrectly sized the nested skip button at
80%; it now applies only to the primary direct action. All three native bars
have a compact centred `Geç` and space for an ordinary full computer name.
Sıla's content-box padding inflated its green board/cargo into each other;
border-box sizing fixes both bounds. A passed gift shortcut also retires at
visual contact so a delayed snapshot cannot put it over steering.

İftar's narrow stall padding/gaps clipped numeric labels. Its visible course
fraction now caps at the current goal: extra portions remain legal, score
normally and count toward later goals. No authoritative timing/scoring changed.

The latest Bayram native-shell nine-size DPR3/4× CPU mean range is
59.91–60.06 fps; the retained Sıla nine-size playing range is 54.11–60.00 fps.
İftar's stronger five-size native-shell, two/three-stove and thirty-diner range
is 44.40–59.41 fps. Means are bounded desktop observations, not instantaneous
floors or phone guarantees. Bayram's synthetic overload reaches quality 2,
pixel ratio ≤.8 and shadows off; İftar naturally reaches quality 1/ratio 1.1.
Earlier measurements below are historical and do not establish DPR3 readiness.

Focused reproduction:

```sh
ALL_PHONE_SIZES=1 node tests/review/reveal-bar.mjs
ALL_PHONE_SIZES=1 node tests/bayram-visual-browser.mjs
node tests/seasonal-character-browser.mjs
IFTAR_REVIEW_ONLY=1 node tests/iftar-visual-browser.mjs
```

On PowerShell set those environment variables with `$env:NAME='value'`.
The compositor consumes output directories printed by the scene tests:
`tests/review/portrait-contact-sheets.mjs` and `elder-contact-sheet.mjs`.
Only the compressed media and these sanitized sheets/stills are retained here;
raw captures, measurements and disposable records are local scratch data.

Sıla's full-trunk/quiet-welcome investigation is on
[#22](https://github.com/Ercenk/videocastsandbox/issues/22), not a release gate.
The recorder never drops after its first six gifts, while novice projected
scores exhaust their budget early. Its clock uses variable one-second jumps,
not one fixed multiplier. The real 167→240-second welcome gap is 73 seconds;
the observed accelerated clip holds it for 8–10 seconds. Normal-clock recording
and a separate product decision precede any rule change.

## Reproduce the evidence

Follow the [fresh-machine setup](../../README.md#rehearse-locally). Install
Microsoft Edge separately. Video recording additionally needs Playwright's
FFmpeg asset; if missing, install it with:

```sh
npx playwright-core install ffmpeg
```

Portable recorders resolve the checkout from their module URL and write to a
new temporary output directory printed on completion:

```sh
node tests/review/bayram-recording.mjs
node tests/review/sila-recording.mjs
```

The portable İftar suite also records its actual default-field round when
`ACTUAL_ROUND=1` is set. In PowerShell:

```powershell
$env:ACTUAL_ROUND='1'
node tests\iftar-visual-browser.mjs
Remove-Item Env:\ACTUAL_ROUND
```

Its inspected outputs go to the ignored `node_modules/.cache/iftar-visual`
directory, not a session folder. No private record file or account is needed.

They start only disposable loopback fixtures, never contact the live host, and
stop their own servers. The Sıla recorder clears its records setting so it cannot
write to an inherited private records file. A missing-store warning in that
fixture is expected. Keep or delete only the specific output directory you own.
The audio helper intercepts generated Web Audio, not a microphone; a zero-gain
carrier preserves silence and muxing never uses `-shortest`.

### Packaged records compatibility

Select a **local** Docker context, then build and check the candidate image:

```sh
docker build --tag games-review:candidate .
node tests/review/records-image-compatibility.mjs games-review:candidate
```

This creates and removes its own disposable volume, never opens operator records,
and rejects remote Docker endpoints. It uses the verified 5e3f408 image as the
baseline: three synthetic opted-in finishes survive the candidate reader and
non-overwriting initialization; three more survive an image-only rollback
reader, with file hashes unchanged. The clock is fixed to avoid weekly rollover
flakiness. JSON evidence is printed to standard output, not committed data.

This generic-name roundtrip is not universal backward name compatibility.
The newer image validates saved names structurally, independent of join filtering.
The `5e3f408` reader can reject ordinary names such as `Bayram Kaya`; rollback
keeps games available and preserves entries, but lists/new saves can be unavailable
until the newer image returns. Never edit or delete records to fix that limitation.
The fixture additionally writes nine synthetic entries including that name,
starts the real older hosted entrypoint with a fixed fixture clock, checks health,
plays all four games and finishes three rounds without changing the file, then
checks that the newer image restores all lists. Both startup and finished-round
hashes match; no reset, rename or deletion is used to recover.

The final local candidate passed this three-row/six-row roundtrip and hardened
smoke checks without `GAME_HOST_EMAILS`: host GET/actions return 404. The only
Compose delta is the optional empty-default mapping
`GAME_HOST_EMAILS: ${GAME_HOST_EMAILS:-}`. It is not needed for this image-only
release; current operator Compose/environment can stay unchanged. Enabling the
host is a separate configuration decision described in HOSTING.

## Limits and separate acceptance

These are desktop Edge captures, not actual-phone, Safari/TikTok-browser,
invited-human or production performance evidence. Focused tests exercise
three review sizes, real desktop 4× CPU throttling, five synthetic round
transitions, hidden-page pause and stable GPU resources. Sıla's 390px fixture
measured about 60 fps. An earlier 30-diner İftar fixture measured about 47–54 fps
and engaged automatic quality steps. Current results-only 30-diner checks
measured 58.52/59.88/59.89 fps at 320/390/430px with stable geometry/texture
counts over five transitions.

Final **playing-phase** CDP 4× CPU checks use the normal six-participant field,
eight visible dish targets, 10 Hz updates and 120 measured frames per case:

| Portrait size | Two stoves: mean fps / frame ms | Three active stoves: mean fps / frame ms |
| --- | --- | --- |
| 320×568 | 59.58 / 16.79 | 59.84 / 16.71 |
| 390×844 | 54.10 / 18.49 | 59.09 / 16.92 |
| 430×932 | 59.37 / 16.84 | 55.45 / 18.03 |

All six desktop means exceed 30 fps; 390px engaged quality level 1, the others
level 0. These are bounded synthetic desktop measurements, not steady 60 fps,
instantaneous frame-rate guarantees or phone readiness.

Quality steps reduce pixel ratio, shadows, particles and crowd detail; no one
of the six features is omitted. Reduced motion deliberately uses calm
equivalents. [#12](https://github.com/Ercenk/videocastsandbox/issues/12) retains
real-phone/player acceptance; [#7](https://github.com/Ercenk/videocastsandbox/issues/7)
retains operator checks/backups. Pool is not part of this 3D pass.
