# Golf Analysis: Road to Scratch

The owner is a golfer working toward a scratch handicap. This repo is **Swing Lab**, an installable web app (PWA)
that analyzes golf swing videos on the device and turns the results into a practice plan, together with
on-course stats the owner copies from Arccos (Arccos Golf Air sensors, Arccos rangefinder).

## How the app works
- `js/pose.js`: MediaPipe Pose Landmarker (vendored in `lib/`, models in `models/`) runs per video frame in the browser.
- `js/analysis.js`: finds swings (address/top/impact/finish), computes metrics, and `diagnose()` turns them into faults.
  Pure functions; no DOM. Distances are in torso lengths (TL) so they don't depend on camera distance.
- `js/coach.js`: fault library (`FAULTS`), priorities that blend faults with Arccos stats, weekly plan, club picker.
- `js/app.js`: hash-routed screens (#analyze, #session-<id>, #progress, #practice, #plan = "My game", #course). `js/store.js`: IndexedDB.
- No build step and no dependencies at runtime. Serve the folder statically (`python3 -m http.server`).

## Rules
- Everything stays on the user's device. No analytics, no uploads, no third-party requests at runtime. One exception, opt-in: "Sync from your data repo" (`js/sync.js`) reads one shot file from the owner's private GitHub repo via api.github.com with a read-only fine-grained token the user pastes in. The token lives only in IndexedDB (kv `sync`), never in backups, and nothing is ever sent to GitHub but that read. Second exception, opt-in: "Swing videos from Google Drive" (`js/drive.js`): the owner's own Google OAuth client ID (Google's redirect sign-in, no Google script loaded, scope drive.readonly), then the app lists one folder and downloads only the videos the user picks; analysis stays on the device. The hour-long access token lives only in IndexedDB (kv `drive`, with which videos were analysed or hidden), never in backups.
- Arccos has no public API: never scrape it or use private endpoints. Stats are entered by the user.
- Be honest about what one 2D camera can measure. Label estimates as estimates.
- Coaching content must be specific (feel, drill, reps, checkpoint, how to verify), never generic tips.
- Values shown in HTML go through `esc()`.
- Test the engine with `node test/synthetic.mjs` and the importers with `node test/rangex.mjs`, practice-swing detection with `node test/shot.mjs`, the guided-replay helpers with `node test/replay.mjs`, practice analysis and the verdict with `node test/practice.mjs`, repo sync with `node test/sync.mjs`; Drive helpers with `node test/drive.mjs`; the RangeX screen reader with `node test/screenread.mjs`, simulator ball + body insights with `node test/simcoach.mjs`; test screens with Playwright against a local server.
- On every release bump `VERSION` in `js/app.js` and `CACHE` in `sw.js` together (the version shows at the bottom of the app).
- Keep the stored data format backward compatible (sessions in IndexedDB, backup JSON `version`).

## Agents (in .claude/agents)
- `golf-coach`: PGA-Tour-level coach. Reads sessions/metrics/Arccos stats, decides what to fix, owns `js/coach.js` content and fault thresholds.
- `app-pm`: product manager. Owns `docs/ROADMAP.md`, writes specs, decides what to build next and in what order.
- `ux-designer`: owns look and usability (`css/`, markup in `js/app.js`, `index.html`), checks screens on a phone-sized viewport.
- `cv-engineer`: owns measurement accuracy (`js/analysis.js`, `js/pose.js`).
- `qa-tester`: verifies changes end to end before they ship.
- `range-analyst`: RangeX / launch-monitor data: reads shot links and exports, ball-flight analysis, practice trends, owns the importers in `js/imports.js`.

## Strategy hole photos
- `img/holes/*.jpg` are real holes from USDA NAIP aerial imagery (public domain, fetched at build time from imagery.nationalmap.gov), cropped and rotated so the shot plays up the frame. `PHOTO_HOLES` in `js/quiz.js` places ball, pin and targets on them. They ship with the app (listed in `sw.js`); the app never fetches imagery at runtime.

## Guided replay
- `js/replay.js` drives the session's player: guided stops at setup/top/pre-impact/finish with a coaching line each, three live measurements with a synced graph, and one large pane that shows the video with its skeleton scan, or (toggle) a cut-out "studio" view (MediaPipe segmentation masks, stored run-length encoded at 120 px wide only for frames inside swings, an optional field on the `poses` record). Outlines are made after tracking (`trackOutlines`), only for swing frames and only on the GPU path: segmentation on the CPU path (always used on iPhone) hangs or aborts. Without a stored outline the replay cuts the golfer out with a body-shaped mask drawn from the joints (`bodyMask`). The rotatable 3D view was removed at the owner's request; older `poses` records may still carry a `world` field, which is ignored.
- Practice swings (`js/shot.js`): impact click in the audio, then the ball leaving its spot; when neither can tell, the routine: a swing clearly slower than a neighbouring swing in the same video (within 40 s), or taken away from where the next swing is hit, is practice. The user can flip any swing, and "Copy shot details for Claude" copies each swing's evidence. The shot tracer was removed at the owner's request; old sessions may still carry `tracer` fields, which are ignored.
- The clubhead path is estimated from the hands and arms (the pose model does not see the club) and is always drawn dashed and labelled "estimate".

## Coaching diagrams
- `js/anim.js` animates a jointed 3D golfer (pelvis and chest turn about the spine, hands on a tilted swing plane, wrist hinge and release, two-bone arms and legs) seen down the line or face on, drawn as a smooth human golfer by `js/human3d.js` (SVG keeps the guides and props). Fault params bend the model swing; drills add props and guides in the projected 2D space.
- `js/human3d.js`: WebGL2 ray-marched golfer (rounded body shapes blended together, cap, shirt, trousers, shoes, glove, club, soft shadow). One shared GL canvas is copied into each 2D canvas; the camera comes from `anim.js` `makeCam`/`orbitCam` so it lines up with the SVG guides. It is a generic figure posed from the joints, not the user's real body. The floor shadow falls away from the camera. Used by the coaching diagrams; without WebGL2 they keep the SVG figure.

## Videos from Google Drive
- The Analyze tab lists new videos in the connected folder; the user picks a club per video (unticks to skip, or hides). `driveAnalyse` runs `run()` once per club (one session per club), each video downloaded just before it is analysed (`run` accepts `{ name, load }` items). Each row shows Drive's thumbnail (an `<img>` from Google's short-lived thumbnail link, the one request outside api calls) and plays the video in the row on tap; that download is kept for the visit and reused by the analysis. Club `<option>`s carry a `value`, because the translation layer rewrites option text.

## Videos of the RangeX screen (simulator)
- `js/screenread.js`: when a video looks like the RangeX bay screen (a cheap colour check: big blue panel, orange labels), `run()` treats it as a simulator video. Tesseract (vendored in `lib/tesseract`, Apache-2.0, loaded only when needed and kept in the `swing-lab-models` cache) reads the orange labels, an affine grid fills in labels it missed, then the white values under each label are read as one sheet. Up to five frames are read and voted; RangeX's fixed decimals restore dropped points, and smash vs speeds, face-to-path vs face and path, and total vs carry catch misreads.
- Assumed every time (the owner asked): RangeX's layout, metres and mph, the club shown on the screen ("Wedge 56 (S)", top left; `readClubText` finds the tiny text by its bright rows and widest column run, enlarges it smoothly and reads it as grey, not black and white, which turns 6 into 8; `voteClub` needs two frames that agree and a majority), else the club picked for the video (a wedge's loft is then asked once on the review card and remembered as `settings.rxWedge`), replay at the speed read from "x1:4" (4 if unreadable). When the numbers add up the shot is saved straight to the day's "RangeX" practice session (same ids as the analyst's, so duplicates are skipped); otherwise it waits on the Analyze tab's review card (kv `rxPending`).
- The swing: the label grid is also found every ~0.8 s to follow the screen as the phone moves; `paneCrop` cuts out RangeX's two replays (`PANES`: back camera = down the line, front = face on) at a fixed size, `trackVideo({ crop, maxFps: 15 })` tracks them (landmarks in the window's pixels, so phone shake isn't body movement), and `analyze` runs at video fps × replay speed (real time). Each video and angle becomes its own session (never merged across videos) (`sim: true`, `rx: [shot]`, clips carry `pane`, `crop` keyframes, `timeScale`, `videoKey` because both clips share one stored video). The replay draws the cropped window and shows real-time speeds.
- `js/simcoach.js` (pure): `simInsights()` reads the ball numbers with the faults from both angles of the same swing (path + over the top / early extension / reverse pivot, face to path, attack + hanging back, smash + early extension), each pointing at a fault's fix and a RangeX check; matching faults are boosted in the session's priorities. Full or partial swing is decided by the video only (`swingSize`: hands at or above the shoulders at the top, `hand_height_top` ≥ -0.25 TL, from either angle, is full); a short carry or low speed never makes a swing partial (the owner's full 56° swings carry ~15 m). Without the top of the backswing on video the swing is taken as full and a note says so. A full swing whose club speed is under 60% of the golfer's usual speed with that club (median of 5+ Practice shots) or of `FULL_SPEED` is flagged as a heavy strike or a RangeX misread, and its smash isn't judged. Partial swings aren't diagnosed on path and face. Shown as "Ball and body together" on the session report. The card has "Wrong club?" (`fixSimClub`: both angles' sessions and the matching Practice shots, found by `rangeMatches` on club + measured numbers) and "Remove from Practice" for misread shots.
- Every analysis keeps a per-video log (`runLog`, kv `lastRun`: screen check fractions, club texts read per frame, where the club came from, what was saved, swings found). The Analyze tab lists it after a run (and for 3 days after) and "Copy details for Claude" includes it: ask the owner for it when a batch goes wrong.
- Tests: `node test/screenread.mjs`, `node test/simcoach.mjs`. Never commit the owner's videos as fixtures (they show the owner).

## Practice and My game
- `js/practice.js` (pure): launch-monitor shots stored in kv `range` (sessions of shots, yards and mph, right = positive) analysed per club against per-club-type targets (`TARGETS`): strike (smash, heel/toe guessed from curve against face-to-path), attack, face-to-path, path, start line, dispersion, distance control, launch/spin. Shots with club numbers the monitor clearly misread are flagged and keep only their ball flight. Returns what's going well and a scored work list, each item with feel, drill and checkpoint. Fewer than 10 shots of a club is labelled an early read.
- `js/charts.js`: SVG strings for the Practice tab (dispersion, face vs path, strike, launch/spin, gapping, per-session trends) and the My game area bars.
- `js/verdict.js`: `gameVerdict()` blends on-course Arccos stats (these decide each area's rating when present), practice reports and swing-video faults into a verdict per area (driving, approach, short game, putting), top three priorities, and range-vs-course notes.
- The #plan tab is labelled "My game": the verdict on top, the existing plan below.
