# Golf Analysis: Road to Scratch

The owner is a golfer working toward a scratch handicap. This repo is **Swing Lab**, an installable web app (PWA)
that analyzes golf swing videos on the device and turns the results into a practice plan, together with
on-course stats the owner copies from Arccos (Arccos Golf Air sensors, Arccos rangefinder).

## How the app works
- `js/pose.js`: MediaPipe Pose Landmarker (vendored in `lib/`, models in `models/`) runs per video frame in the browser.
- `js/analysis.js`: finds swings (address/top/impact/finish), computes metrics, and `diagnose()` turns them into faults.
  Pure functions; no DOM. Distances are in torso lengths (TL) so they don't depend on camera distance.
- `js/coach.js`: fault library (`FAULTS`), priorities that blend faults with Arccos stats, weekly plan, club picker.
- `js/app.js`: hash-routed screens (#analyze, #session-<id>, #progress, #plan, #course). `js/store.js`: IndexedDB.
- No build step and no dependencies at runtime. Serve the folder statically (`python3 -m http.server`).

## Rules
- Everything stays on the user's device. No analytics, no uploads, no third-party requests at runtime.
- Arccos has no public API: never scrape it or use private endpoints. Stats are entered by the user.
- Be honest about what one 2D camera can measure. Label estimates as estimates.
- Coaching content must be specific (feel, drill, reps, checkpoint, how to verify), never generic tips.
- Values shown in HTML go through `esc()`.
- Test the engine with `node test/synthetic.mjs` and the importers with `node test/rangex.mjs`, practice-swing detection and the tracer with `node test/shot.mjs`, the guided-replay helpers with `node test/replay.mjs`, the 3D clean-up with `node test/body3d.mjs`; test screens with Playwright against a local server.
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
- `js/replay.js` drives the session's player: guided stops at setup/top/pre-impact/finish with a coaching line each, three live measurements with a synced graph, a cut-out "studio" view (MediaPipe segmentation masks, stored run-length encoded at 120 px wide only for frames inside swings) and a rotatable 3D view (world landmarks cleaned in `js/body3d.js`: one body frame from address, smoothing, fixed bone lengths, planted feet, estimated club; drawn as a smooth golfer by `js/human3d.js`). Both are optional fields on the `poses` record. Outlines are made after tracking (`trackOutlines`), only for swing frames and only on the GPU path: segmentation on the CPU path (always used on iPhone) hangs or aborts. Without a stored outline the replay cuts the golfer out with a body-shaped mask drawn from the joints (`bodyMask`); without world landmarks the 3D button is disabled.
- The clubhead path is estimated from the hands and arms (the pose model does not see the club) and is always drawn dashed and labelled "estimate".
- The shot tracer is drawn on both the video and the cut-out scan (the scan widens to take in the flight).

## Coaching diagrams
- `js/anim.js` animates a jointed 3D golfer (pelvis and chest turn about the spine, hands on a tilted swing plane, wrist hinge and release, two-bone arms and legs) seen down the line or face on, drawn as a smooth human golfer by `js/human3d.js` (SVG keeps the guides and props). Fault params bend the model swing; drills add props and guides in the projected 2D space.
- `js/human3d.js`: WebGL2 ray-marched golfer (rounded body shapes blended together, cap, shirt, trousers, shoes, glove, club, soft shadow). One shared GL canvas is copied into each 2D canvas; the camera comes from `anim.js` `makeCam`/`orbitCam` so it lines up with the SVG guides. It is a generic figure posed from the joints, not the user's real body. `body3d.mannequinFrame` keeps noisy depth from bending a knee backward or tipping the head off the neck. The floor shadow falls away from the camera. Without WebGL2 both views fall back to the SVG mannequin.
