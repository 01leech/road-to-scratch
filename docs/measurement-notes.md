# Measurement notes (cv-engineer)

How every number in Swing Lab is produced, what it is good for, how wrong it can be, and what would make it
better. Source: `js/analysis.js`. Tests: `node test/synthetic.mjs`.

**Read this first.** All accuracy figures marked *synthetic* come from the stick-figure generator in
`test/gen.mjs`, where the true timing is known exactly. Figures marked *estimate* are my engineering judgement
for real phone video. The engine has been
checked against filmed computer-golfer swings with known truth (next section), but **not yet against real swing video
with known ground truth.** Until it is, treat real-world errors as estimates.

## 0. Checked against known swings (rules version 2)

The app's 3D golfer was given one planted fault (or none), filmed by a virtual phone camera at different heights and
offsets, and tracked by the same pose model the app uses. 28 swings were used to set the rules, 15 more (weaker
faults, other cameras, shirts and speeds) were kept back.

| | Faults found | Not sure | False faults |
|---|---|---|---|
| Kept-back swings (11 faults, 4 clean), old rules | 8 | – | 45 |
| Kept-back swings, new rules | 10 | 1 | 0 |

One kept-back clean swing was first read from the wrong camera angle because the takeaway was timed far too early; that bug was
fixed afterwards, so the kept-back set is no longer fully independent. Timing: takeaway about 10 ms, top 20 ms, impact
25 ms off (median); impact is exact when the ball or the strike's sound gives it. Tempo reads about 10% low.
Not measurable this way: a slightly short shoulder turn (the pose model sees almost the same width), a slightly
hunched setup, and the trail knee (reported as "not sure"). The computer golfer is not a real person: clothes, light,
blur and a real swing's variety are not covered. `test/known-swings.json` keeps 12 of these as a test.

What changed with version 2: posture is measured hips to head (hips to shoulders reads up to 10° off when the shoulders
turn); setup, top and impact are medians over a few frames; the top is the middle of two readings; a fault needs two
checks to agree and to show in at least half the swings; `RULES_BY_VIEW` in `js/analysis.js` holds every threshold and
replaces the older ones quoted in sections 4 and 5.

Units: distances are in torso lengths (TL), the distance from hip centre to shoulder centre at address (about
45–55 cm on an adult). Angles are in image degrees. Directions assume a right-hander. Left-handers and mirrored
video are normalised (see "Handedness and mirroring").

## 1. Pipeline

1. **Pose**: `js/pose.js` runs MediaPipe Pose Landmarker on every frame, at up to 60 fps (`maxFps`). It
   returns 33 image landmarks (x, y in pixels plus a visibility score) and rough 3D "world" coordinates for
   the shoulders and hips.
2. **Hands**: the mean of the two wrists. If one wrist has visibility below 0.3, the other is used alone. If
   neither is visible, the frame counts as a gap and is filled by linear interpolation.
3. **Swing detection** (`findSwings`):
   - **Impact candidates**: frames where the hands are at a local low point (within ±0.1 s) and moving fast.
     Hand speed is measured relative to the heavily smoothed body centre, so a person walking does not count
     as fast hands. "Fast" means above both 4 TL/s and 30% of the clip's 97th-percentile speed.
   - **Top**: the highest hand point in the 0.75 s before impact.
   - **Rejections** (each one is listed with its reason in `analyze().rejected`):
     - the hands rise less than 1.0 TL from top to impact (chip, waggle or half swing);
     - the hands are below shoulder height at the top (more than 0.15 TL below);
     - the hands are not low at impact;
     - there is no follow-through (the hands rise less than 0.6 TL within 1.2 s after impact);
     - the downswing is longer than 0.75 s (slow-motion rehearsal, or a slow-mo file playing at 30 fps);
     - the downswing is outside 0.12–0.7 s, the backswing is outside 0.35–2.5 s, or the tempo is outside 1:1–7:1;
     - there is no pose within 0.1 s of a key frame.
   - **Takeaway start (address)**: walk back from the top along `e(t)`, the distance of the hands from their
     position at the top. `e` falls steadily through the backswing and is flat at address. During a waggle it
     falls again, because the waggle moves the hands toward the top. The walk stops at the first clear drop
     below the running maximum.
     - The address level is the median of the plateau.
     - The onset is the last crossing of `level − δ`, refined with a quadratic (ease-in) extrapolation from the
       crossings at `δ` and `4δ`. δ scales with the measured landmark jitter.
     - A waggle, a forward press or a long address routine does not lengthen the backswing. The old "last
       still frame" rule did.
   - **Sub-frame timing**:
     - Impact uses a 3-point parabola vertex on hand height (very light smoothing). The hands move fast at
       impact, so the extremum is sharp and well conditioned.
     - The top uses a least-squares fit of two half-parabolas that share a vertex. The fit runs on the
       unsmoothed hand height over ±0.07 s. The hands decelerate slowly into the top and accelerate quickly out
       of it, and a symmetric fit or smoothing would bias the top 10–20 ms early.
   - Swing objects keep the integer frames (`address`, `top`, `impact`, `finish`) for stills. They also gain
     `t: {address, top, impact}` (fractional frames), `fps` and `quality` (see section 3).
4. **Metrics** (`swingMetrics`) are computed on the key frames (nearest pose within 0.1 s). Their keys are
   unchanged, plus two new ones: `confidence` and `spine_tilt_top`.
5. **Summary and diagnosis** (`analyze`, `diagnose`):
   - Swings with `confidence` < 0.5 (`CONF_MIN`) stay in the list with `lowConfidence: true` but are left out
     of the summary and the diagnosis.
   - `diagnose()` also skips a fault (or strength) when the measurement group its evidence relies on averages
     below 0.5 (`QUALITY_MIN`). Each skipped fault is listed in `skipped` with the reason.

## 2. Handedness and mirroring

Everything that depends on direction is worked out from image geometry, not from MediaPipe's left/right labels:

- Ball side (DTL): hands vs. hips at address.
- Target side (face-on): hands at the top.
- Hands: the mean of both wrists.
- Trail knee (DTL): the more visible knee.

So a left-hander and a mirrored selfie video give the same numbers as the right-hander (both tested).
MediaPipe swapping L/R labels mid-swing should not matter either, but that case is not tested. One exception: `handed` (face-on) uses the labels, so it reads wrong
on mirrored video when MediaPipe labels the mirrored body anatomically.

## 3. Per-swing quality and `confidence`

`sw.quality` holds groups from 0 to 1. Visibility v maps to a score with `clamp((v − 0.35) / 0.4)`, so 0.75 or
higher counts as fully visible.

| Group | From | Used by (diagnose gating) |
|---|---|---|
| hands | wrist visibility at address/top/impact, minus the share of interpolated frames in the downswing | tempo, path |
| shoulders, hips, head | visibility at address/top/impact | posture, early extension, setup, sway/slide, tilt, head faults |
| knees | hip/knee/ankle visibility on the better side at address/top | trail knee |
| arms | shoulder/elbow/wrist at the top, better side | lead arm |
| feet | ankles and hips at the finish | finish on back foot |
| timing | downswing length in frames: `(frames − 3) / 9`, so ≥ 12 frames (≥ ~45 fps) = 1 and 30 fps ≈ 0.6. Reduced by gaps in the downswing and by an unclear address. | tempo, path |
| noise | landmark jitter from second differences: 0.015 TL is fine, 0.06 TL is useless | overall |
| alignment (DTL) | shoulder width at address. The shoulders should overlap from down the line; a wide shoulder line means the camera is off the target line. | path |
| plausible | tempo between 1.5 and 5 | overall |
| gaps | share of frames without a pose (or hands) between address and finish | overall |

`confidence = (0.35·hands + 0.35·shoulders + 0.2·hips + 0.1·head) × gaps × √timing × noise × plausible`

- A clean 60 fps swing scores 1.0.
- A clean 30 fps swing scores about 0.8.
- 0.02 TL of jitter gives about 0.9; 0.04 TL gives about 0.45, which is flagged.
- One swing where every landmark has visibility 0.35 gives 0 (flagged).

## 4. Metrics

Each entry covers how the metric is computed, what it is valid for, its expected error, and what would make
it more accurate.

### Timing

**`backswing_s`, `downswing_s`, `tempo`** (all views)
- **How:** `(t.top − t.address) / fps` and `(t.impact − t.top) / fps`, both with sub-frame times (section 1).
  `tempo` is the ratio.
- **Valid for:** full and 3/4 swings, including practice swings. Waggles before the takeaway no longer count.
  It is a hands-based tempo, so it is **not identical to the "Tour Tempo" club-based convention.** The hands
  reach their top before the clubhead stops (the club keeps loading in transition). A hands-based ratio
  therefore reads somewhat lower than a club-based one; my estimate is 0.1–0.3. Thresholds should allow for
  that until it is calibrated on real video.
- **Expected error:**
  - *Synthetic*, no jitter (10 sampling phases):
    - tempo mean absolute error 0.03 at 30 fps and 0.014 at 60 fps;
    - the old integer-frame and last-still-frame method was off by 0.5–0.6, mostly from the address rule.
  - *Synthetic*, 2–4 px jitter (0.01–0.02 TL), per swing:
    - impact ±1–3 ms;
    - top ±10–25 ms;
    - takeaway ±15–35 ms;
    - session tempo mean absolute error 0.15–0.18 at 30–60 fps and 0.07 at 240 fps.
  - *Synthetic*, 10% dropped frames plus a 3-frame gap right after the top: session tempo mean absolute
    error about 0.27.
  - *Estimate*, real video:
    - per swing ±0.25 at 30 fps and ±0.15 at 60 fps;
    - a 5-swing average is about half that;
    - impact (lowest hands) can differ from ball contact by 10–20 ms;
    - the top is inherently ambiguous by ±20–40 ms.
- **More accurate with:**
  - 120–240 fps (needs `trackVideo({ maxFps })` raised; costs processing time);
  - club-head detection, to time the club rather than the hands;
  - an audio impact click (exact impact time);
  - IMU or launch monitor timing (e.g. Arccos or a club sensor), which is ground truth for impact.

**`confidence`** (new): see section 3. It is a measure of data quality, not swing quality.

### Down-the-line (DTL)

**`spine_address`, `spine_top`, `spine_impact`, `spine_loss_top`, `spine_loss_impact`**
- **How:** the angle from vertical of the hip-centre to shoulder-centre line, signed toward the ball. The loss
  values are address minus top/impact.
- **Valid for:** the camera at hip height on the hand line, square to the target line.
- **Expected error:** *estimate* ±3–5° per frame.
  - In DTL the far hip is occluded, so MediaPipe guesses it.
  - At impact the pelvis is about 40° open, which moves the projected hip centre.
  - Trunk side-bend at impact reads as "loss". Some loss is normal; see the coaching review.
  - Camera height changes the apparent angle by a few degrees.
- **More accurate with:**
  - a second (face-on) camera;
  - a pelvis/thorax IMU;
  - a 3D pose model with a proper hip-joint centre.

**`pelvis_to_ball`**
- **How:** horizontal hip-centre motion from address to impact, toward the ball, in TL.
- **Valid for:** early extension trends.
- **Expected error:** *estimate* ±0.04–0.06 TL (2–3 cm), dominated by far-hip occlusion and pelvis rotation.
  It sits close to the 0.08 TL trigger, so a single session is weak evidence.
- **More accurate with:** a belt-buckle marker, a second camera, or a pelvis IMU.

**`head_down_top`, `head_down_impact`, `head_to_ball_impact`**
- **How:** nose displacement from address, in TL.
- **Valid for:** head dip, rise and lunge toward the ball.
- **Expected error:** *estimate* ±0.02–0.03 TL. The nose is one of the most stable landmarks, but head turn
  at impact moves it 1–2 cm with no real head movement.
- **More accurate with:** a higher-resolution crop around the head, or 3D.

**`trail_knee_address`, `trail_knee_straighten`**
- **How:** the hip–knee–ankle angle on the more visible (camera-side) leg.
- **Valid for:** large changes (> 15°).
- **Expected error:** *estimate* ±5–8°. From DTL the thigh rotates out of the image plane, so the 2D angle
  changes without real flexion. The far leg is usually occluded; the visibility gating suppresses it.
- **More accurate with:** a face-on second camera, or 3D.

**`path_offset`**
- **How:** the x offset between the downswing and backswing hand paths, at matched hand heights over the upper
  half of the arc. Positive = outside (over the top).
- **Valid for:** the camera exactly on the hand line, parallel to the target line.
- **Expected error:** *estimate* ±0.05 TL with good alignment. A camera off the target line skews it by about
  0.1 TL per 10° of yaw. `quality.alignment` gates it when the shoulders look wide at address.
- **More accurate with:**
  - a tripod on the target line (a filming guide);
  - club shaft detection (club path is what matters);
  - launch monitor club path (ground truth).

**`hand_height_top`**: hands above shoulder centre at the top, in TL.
- Valid for gross length-of-swing trends only.
- Expected error ±0.05 TL (*estimate*).

### Face-on (FO)

**`hip_sway_top`, `hip_slide_impact`**
- **How:** hip-centre x shift from address to top/impact, signed toward the target, in TL.
- **Valid for:** the camera square to the golfer, at chest or hip height.
- **Expected error:** *estimate* ±0.03–0.05 TL. As the pelvis turns, the projected hip centre moves without
  any real lateral shift.
- **More accurate with:** pressure plates (real pressure shift), a pelvis IMU, or 3D.

**`head_sway_top`, `head_ahead_impact`**
- **How:** nose x shift.
- **Expected error:** *estimate* ±0.03 TL. Head rotation at the top moves the nose about 1–2 cm.
- **More accurate with:** the ear or head-centre landmarks (MediaPipe has ears), or 3D.

**`spine_tilt_address`, `spine_tilt_impact`, `spine_tilt_top`** (`spine_tilt_top` is new)
- **How:** the hip to shoulder line from vertical, positive = away from the target.
- **Expected error:** *estimate* ±3°.
- `spine_tilt_top` feeds `reverse_pivot`: tilting toward the target at the top is a better signal than head
  movement.

**`lead_arm_top`**
- **How:** the shoulder–elbow–wrist angle of the lead arm (the arm on the target side at address) at the top.
- **Expected error:** *estimate* ±8–10°. The wrists overlap at the top and blur.
- A straight arm always projects straight, so the error is one-sided: the metric can under-read a straight
  arm only through landmark error, never through projection.
- **More accurate with:** a higher-resolution crop, or a DTL second view.

**`finish_weight_lead`**
- **How:** hip centre between the trail ankle (0) and lead ankle (1) at the finish.
- **Expected error:** *estimate* ±0.1. Ankles are often low-visibility, so the `feet` group gates it.
- **More accurate with:** pressure plates or force plates.

**`handed`**: from the lead shoulder label. It is unreliable on mirrored video; see section 2.

### 3D estimates (both views)

**`shoulder_turn_est`, `hip_turn_est`, `x_factor_est`**
- **How:** the yaw of the shoulder and hip lines from MediaPipe world landmarks, top vs. address.
- **Valid for:** rough face-on trends only. Monocular depth is weak, worst along the camera axis, which is the
  target line in DTL. `limited_turn` is now only called from face-on video.
- **Expected error:** *estimate* ±15–25°.
- **More accurate with:** two synced cameras, IMUs on the pelvis and thorax, or a 3D capture system.

## 5. Coaching review (`docs/coaching-review.md` section 2): what was applied

**Applied in `diagnose()`:**

| Fault | Change |
|---|---|
| early_extension | `spine_loss_impact` > 6° (full 14°); `pelvis_to_ball` > 0.08 TL (full 0.22) |
| trail_knee_straightens | > 15° (full 30°); severity halved unless `spine_loss_top` > 2° |
| stuck_inside | < −0.35 (full −0.6); severity halved unless early_extension is also present (see the modification below) |
| head_dip | > 0.10 (full 0.22) |
| tempo_quick / tempo_slow | < 2.4 / > 3.7; band widened below 50 fps (see the modification below) |
| tempo_inconsistent | needs ≥ 5 usable swings |
| hip_sway | > 0.15 (full 0.32) |
| head_sway | > 0.20 |
| reverse_pivot | head < −0.10 (full −0.22), **or** the new `spine_tilt_top` < −2° (tilted toward the target at the top) |
| finish_on_back_foot | < 0.65 |
| lead_arm_collapse | < 145° |
| limited_turn | < 65°, face-on only |
| Implausible values | spine at address < 10° or > 60°, \|path_offset\| > 1 TL, or shoulder turn > 140°: the related faults are skipped with a filming hint in `skipped` |

**Applied with a modification:**

- **Tempo below 50 fps**: I use 2.3–3.9 instead of the recommended 2.2–4.0. Sub-frame timing removed most of
  the ±1-frame quantisation the recommendation was based on (synthetic 30 fps error: 0.03 without jitter and
  about 0.18 with jitter, not ±0.35). The cut-off is 50 fps, not 60, so 50 fps PAL cameras get the normal
  band. The fault evidence text says when the clip was below 50 fps and suggests 60 fps.
- **stuck_inside**: the severity is halved without early extension rather than suppressed. From DTL, early
  extension is the only body-stall signal available (hip slide is face-on only), and a halved severity keeps
  a strong hand-path signal visible.

**Rejected:**

- **reverse_tilt_impact second check** (tilt change from address): measured address tilt includes the grip
  offset and hip-landmark noise. A second trigger on a difference of two noisy angles (about ±4°) would add
  false positives. Kept the single `tilt < 0` rule.
- **hanging_back halved for driver**: sessions have no club tag yet. Revisit when they do.
- **New faults from section 3** (lunge from `head_ahead_impact`, chicken wing, flying elbow, and others): a
  new fault id needs a `FAULTS` entry in `js/coach.js` (golf-coach owns it) before `diagnose()` can emit it.
  `spine_tilt_top` was added and wired into `reverse_pivot`, because that fault already exists.
- **"Synthetic face-on clean swing flags two faults"**: this was a generator bug, not a measurement bug. The
  old generator put the face-on shoulders on the wrong sides and had no weight shift or tilt. The new
  generator models a face-on swing, and the clean face-on case reports no faults.

**Follow-up for golf-coach:** the `verify` texts in `js/coach.js` for the faults above should be updated to the
new thresholds.

## 6. Main remaining risks

1. **No real-video validation.** (Computer-golfer check: section 0.) Every number above needs checking on real clips with known timing (for
   example 240 fps reference video with an audible impact). That is the single most valuable next step.
2. **Hands-based tempo vs. club-based tempo.** The ratio is systematically lower than the Tour Tempo
   convention, by an amount not yet measured. The 3:1 target and the tempo thresholds may need an offset.
3. **DTL hip occlusion.** Early extension, posture loss and spine angles all depend on a guessed far hip.
   Visibility gating only helps if MediaPipe reports low visibility, and it often reports confident guesses.
4. **Camera alignment.** Path offset and spine angles assume a camera on the target line. Alignment is checked
   only through shoulder width at address, which is a weak proxy.
5. **Slow-motion files.** An iPhone slow-mo clip that plays at 30 fps looks like a very slow swing and is
   rejected ("downswing longer than 0.75 s"). Use the original-speed clip, or add slow-mo detection in
   `pose.js` based on the container frame rate.
6. **The default 60 fps tracking cap.** 120 and 240 fps clips are downsampled to 60 fps in `trackVideo`. The
   tests show that 60 fps is good enough for tempo. Raising `maxFps` trades processing time for about half
   the timing error.
7. **The display summary in `js/app.js`** averages every swing, including `lowConfidence` ones. `diagnose()`
   already drops flagged swings itself, so faults are right, but the numbers table can include them. Use the
   exported `summarize(swings.filter(s => !s.lowConfidence))` there.

## Real shot or practice swing
The app looks for a ball that leaves its spot at impact, listens for the strike, and compares the swings of one video. Limits:
- A ball hidden from the camera (behind a foot, very small in the picture, white on a white mat) can't be followed. Without sound either, only the order and the speed of the swings are left: the last of two or three is taken as the shot.
- The video must run until about half a second after impact.
- A practice swing filmed on its own, with no other swing to compare, counts unless the picture proves otherwise; the report then asks.

## RangeX numbers from photos

Measured on the owner's 9 real photos of the bay screen (14 numbers each; the coach's reading of the same pictures as truth). The text reader had 11 of 126 numbers wrong or missing: a dropped first digit (389 for 3389, 1.1 for 41.1), a lost minus, a digit under a reflected shoe. The panel reader (`js/panelread.js`): 126 of 126, all marked sure. Copies of the photos made smaller, blurred, darker, noisier, turned, compressed or with glare also read correctly, except extremes (heavy motion blur, a distant screen that is also blurred), where most doubtful numbers are marked unsure. Of 1,820 numbers in those copies, 21 were wrong and 4 of the wrong ones were marked sure: three were off by 0.1 to 0.2, and one lost its first digit (389 for 3389), which `wayOff` catches. Nine photos from one bay and one phone is a small test: other lighting or a new RangeX layout is untested. The network never saw these photos in training.
