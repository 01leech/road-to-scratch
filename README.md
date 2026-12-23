# Swing Lab

A golf swing analyzer that runs on your phone or computer. Film or upload swing videos and Swing Lab:

- tracks 33 body points in every frame (Google MediaPipe Pose, running **on your device**: videos never leave it)
- finds each swing in a video automatically (address, top, impact, finish)
- measures tempo, posture (spine bend), early extension, hand path (over the top / stuck), head movement, trail knee, and from face-on: sway, weight shift, lead arm, spine tilt
- ranks what to fix and gives a coach-level guide for each fault: causes, checkpoints, feels, drills with reps, progression, and the number that tells you it's fixed
- plays your swing back in slow motion with a skeleton and hand-path overlay
- tracks progress across sessions
- takes your Arccos stats (strokes gained, miss pattern, club distances) to balance the plan and pick clubs from a rangefinder distance

## Run it on your computer

Any static web server works. With Python:

```bash
cd swing-lab
python3 -m http.server 8000
```

Open http://localhost:8000. (Opening `index.html` straight from disk won't work: browsers block the model files on `file://`.)

## Put it on your phone (free hosting)

The camera and "Add to Home Screen" need HTTPS, so host it:

1. Create a GitHub repository and push this folder.
2. In the repository: Settings → Pages → Source: "Deploy from a branch", branch `main`, folder `/ (root)`.
3. After a minute, open `https://<your-username>.github.io/<repo>/` on your phone.
4. iPhone: Share → Add to Home Screen. Android: menu → Install app.

It then works offline, including on the range.

## Filming tips

- **Down the line**: camera behind you on the line from your hands to the target, at hand height.
- **Face on**: camera square to your chest, at belt height.
- Tripod, whole body and club in frame, camera still. Slow motion (120/240 fps) gives much better timing.

## Arccos

Arccos does not offer a public API, so stats are typed in (or pasted) on the **Course** tab from the Arccos app.
Everything can be exported as a JSON backup from the same tab.

## Project layout

| Path | What |
|---|---|
| `js/analysis.js` | Swing detection, metrics, fault rules (pure functions, unit-testable) |
| `js/score.js` | Swing score out of 100 (100 = every visible position in the textbook range) |
| `js/coach.js` | Fault library, priorities, practice plan |
| `js/pose.js` | Video → pose with MediaPipe; drawing helpers |
| `js/app.js` | Screens and storage glue |
| `js/store.js` | IndexedDB storage on the device |
| `lib/`, `models/` | MediaPipe Tasks Vision 1.2.3 (Apache-2.0) and pose models |
| `js/anim.js`, `js/human3d.js`, `models/golfer.bin` | Coaching diagrams: a mannequin made from a human body model (MakeHuman, CC0) on a range photo (Spruit Sunrise, Poly Haven, CC0) checked against recorded swings |
| `test/known.mjs` | `node test/known.mjs` runs the analyzer on tracked swings whose truth is known |
| `test/synthetic.mjs` | `node test/synthetic.mjs` runs the engine on simulated swings |

## Credits

Golfer body: MakeHuman (CC0). The data used in this project was obtained from mocap.cs.cmu.edu. The database was
created with funding from NSF EIA-0196217.

## Limits

A single 2D camera cannot measure club face angle, true club path or exact rotation. Club path is inferred
from the hands and turn numbers are estimates. Thresholds are conservative starting points: tune them in
`diagnose()` in `js/analysis.js` as you collect your own data.
