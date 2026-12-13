# Coaching review (golf-coach)

Review of the fault library, thresholds and practice logic, from a tour-coach point of view.
All numbers are coaching ranges for 2D single-camera measurements in torso lengths (TL, hip-centre to
shoulder-centre at address, so 1 TL is roughly 45–55 cm on an adult). They are not tour averages; where I am
unsure I say so. Directions assume a right-handed golfer.

## 1. What changed in `js/coach.js`

**FAULTS content** (ids and data shape unchanged):
- Fixed inaccuracies:
  - `early_extension`: the old checkpoint said the belt buckle faces the ball at the top. It now says it points away from the target.
  - `early_extension`: replaced the stick-outside-the-trail-hip drill with a wall-at-the-toes check. The stick drill targets sway, not early extension.
  - `tempo_quick` / `tempo_slow`: the metronome drill at 72–80 bpm with impact on beat 4 gave about a 2:1 ratio and a 2-second swing. It is now roughly 200–230 bpm: three beats back, one down.
  - `head_rise`: replaced "keep looking at the coin". Head rise is a symptom of standing up, not of looking up, and staring at the ball restricts release. The new drills are the chair drill and a low-point line.
  - `trail_knee_straightens`: removed "reverse pivot" from the ball flight. That can't be seen down-the-line, and some straightening is normal.
  - `reverse_pivot`: replaced the lead-foot step drill, which is a sequencing drill, with a trail-foot step-back and a shoulder-tilt check.
- Every fault now has at least 2 drills with concrete sets and reps, a progression with a timeline in weeks, and a re-film instruction.
- Root-cause notes added to the text:
  - Standing up at the top → early extension → flip.
  - Hanging back is often caused by sway.
  - Over the top is fed by a reverse pivot.
  - "Stuck" is defined as the chest stalling, not just the hands dropping.
- Uncertainty is labelled:
  - Tempo needs 60 fps.
  - The shoulder turn number is an estimate.
  - Mixing clubs inflates tempo inconsistency.
  - A waggle can make the backswing look slow.
- Verify text still matches the current `diagnose()` thresholds, so the app doesn't contradict itself. If the cv-engineer applies the changes in section 2, update `verify` in the matching faults.

**priorities()** (signature unchanged; each item now also has `causedBy` and `rootOf`):
- Adds a root-cause chain (`FAULT_CHAINS`, exported). For example:
  - setup → `posture_loss_backswing` → `early_extension` → `stuck_inside` / `head_rise` / `head_toward_ball`
  - `hip_sway` → `hanging_back` → `finish_on_back_foot`
  - `reverse_pivot` → `over_the_top`
  - `limited_turn` → `lead_arm_collapse`
- An upstream fault with severity of at least 0.25 inherits part of its downstream faults' score and is always ranked above them. The `why` text says "likely root cause … fix this first" or "probably a result of …".
- The strokes-gained bonus now uses the worst related category, with a small capped bonus for others. Before, it was summed per tag, so faults with many tags won on tag count alone.
- New Arccos links:
  - `reverse_pivot` gets the slice-side miss link.
  - `posture_loss_backswing` gets the two-way miss link.
  - `stuck_inside` and `hip_slide` get the hook-side miss link.

**courseInsights()**:
- Compares strokes lost on and around the green (chipping + putting) with strokes lost in the long game (driving + approach). When the short game and putting are the bigger leak, it says so and gives a 40–60% practice share.
- Adds category-specific advice for approach and driving leaks.
- Reads the driver miss pattern:
  - Two-way miss → strike and face control.
  - One-sided miss → aim so the miss stays in play.
- Fairways advice no longer pushes 3-wood by default: distance usually still pays.
- Flags that putts per round is biased by GIR when strokes gained putting is missing.
- Up-and-down benchmark: roughly half for scratch.

**practicePlan()** (signature and `{day, blocks:[{mins,text}]}` shape unchanged):
- Time is split by strokes gained:
  - The short game and putting get 20–60% of a roughly 60-minute session, in proportion to the strokes they lose.
  - With no strokes-gained data, they get about 20% as maintenance.
  - If too little time is left to do both properly, putting and chipping alternate by day.
- Swing drills progress across the week: slow motion/half swings → 70% → 80–90% then full speed. They rotate through the fault's drills instead of repeating drill 1 every day.
- The secondary fault is never a symptom of the primary one (that should fade on its own). The plan picks the next independent fault.
- Daily mobility and home drills go into a separate "at home" block, not range time.
- Three putting and three chipping blocks rotate, each with a measurable target (for example, 18 in a row from 3 ft, or saves out of 9).
- The final re-film step says to use one club and the same camera position.

**METRIC_INFO target ranges** (display only):

| Metric | Was | Now | Reason |
|---|---|---|---|
| tempo | 2.7–3.3 | 2.6–3.4 | Good players vary around 3:1. At 30 fps, ±1 frame on an ~8-frame downswing moves the ratio by about ±0.35. |
| spine_loss_top | −3…3 | −5…3 | Gaining a little forward bend at the top is not a fault. |
| pelvis_to_ball | −0.1…0.06 | −0.2…0.06 | Good players' pelvis often moves *away* from the ball by impact. That is the goal, not a problem. |
| spine_tilt_impact | 8–28° | 8–32° | Driver swings tilt away more than irons. |

## 2. Recommended threshold changes for `diagnose()` in `js/analysis.js` (for cv-engineer)

| Metric / fault | Current | Recommended | Reason | Confidence |
|---|---|---|---|---|
| `spine_loss_impact` → early_extension | flag > 4°, full at 12° | flag > 6°, full at 14° | Hip-to-shoulder line in 2D DTL: good players' pelvis extends (lead leg straightens) and the trunk side-bends while open at impact, so a few degrees of measured "loss" is normal. Pelvis movement is the more specific sign; keep it as the main trigger. | Medium |
| `pelvis_to_ball` → early_extension | > 0.06, full 0.20 | > 0.08, full 0.22 | 0.06 TL is about 3 cm, which is close to hip-landmark noise from DTL: the near hip occludes the far one, and the hips are rotated about 40° at impact. | Medium |
| `trail_knee_straighten` → trail_knee_straightens | > 12°, full 25° | > 15°, full 30°, **and** only when `spine_loss_top > 2°` (else halve the severity) | Many good players straighten the trail leg noticeably to free the hip turn. It only matters when posture goes with it. The 2D knee angle from DTL also changes as the thigh rotates. | Medium |
| `path_offset` → stuck_inside | < −0.25, full −0.5 | < −0.35, full −0.6; ideally also require early_extension or hip_slide present | Shallowing the hands well under the backswing path is common in good players. "Stuck" needs the body stall too. | Medium-low |
| `path_offset` → over_the_top | > 0.05, full 0.25 | keep | 0.05 TL outside is a reasonable, conservative trigger. | Medium |
| `head_down_impact` → head_dip | > 0.08, full 0.20 | > 0.10, full 0.22 | Good players commonly lower the head 1–2 in (roughly 0.05–0.10 TL) by impact. | Medium |
| `tempo` → tempo_quick / tempo_slow | < 2.5 / > 3.6 | < 2.4 / > 3.7 at ≥ 60 fps. At < 50 fps, only flag if outside 2.2–4.0, and show "film at 60 fps for tempo" | Frame quantisation: at 30 fps the downswing is only about 8 frames. Address detection (last still frame) also moves with waggles and forward presses. | Medium |
| `backswing_s` std → tempo_inconsistent | > 0.12 s | keep 0.12 s, but require ≥ 5 swings (not 3) | 3 swings is too few for a standard deviation. Mixed clubs inflate it. | Medium |
| `spine_address` → setup_upright / setup_hunched | < 25° / > 48° | keep | Sensible for a mid-iron with hip/shoulder landmarks. With a driver, 25° can be normal. If a club tag is ever added, use about 22° for the driver. | Medium |
| `hip_sway_top` → hip_sway | > 0.12, full 0.30 | > 0.15, full 0.32 | Some pelvis shift away from the target is normal. The projected hip centre also moves as the pelvis turns face-on. | Medium-low |
| `head_sway_top` → head_sway | > 0.18, full 0.40 | > 0.20, full 0.40 | Head movement of 2–4 in away from the target is common with the driver. | Medium-low |
| `head_sway_top` → reverse_pivot | < −0.08, full −0.20 | < −0.10, full −0.22, and better: add `spine_tilt_top` (see section 3) and flag when the spine tilts toward the target at the top | Head toward the target alone also fits "centred" pivot styles. | Medium |
| `hip_slide_impact` → hanging_back | < 0.0, full 0.15 | keep < 0.0, but halve the severity when the session is clearly driver (unknown today) | Good players do shift by impact, but less so with the driver. | Medium |
| `hip_slide_impact` → hip_slide | > 0.35, full 0.60 | keep | Conservative. | Medium |
| `finish_weight_lead` → finish_on_back_foot | < 0.6, full 0.2 | < 0.65, full 0.25 | Good players finish with hips at or past the lead ankle (about 0.9–1.1). **Note:** the synthetic face-on "clean" swing in `test/synthetic.mjs` flags finish_on_back_foot:1 and reverse_tilt_impact:1, which suggests a generator or measurement problem. Check it before tuning. | Medium |
| `lead_arm_top` → lead_arm_collapse | < 150°, full 120° | < 145°, full 115° | A straight arm stays straight in any 2D projection, so this can't over-read a straight arm. But wrist landmarks are noisy at the top (hands overlap, motion blur), and many good players have some bend. | Medium-low |
| `spine_tilt_impact` → reverse_tilt_impact | < 0°, full −10° | keep, and use the change from address (`spine_tilt_impact − spine_tilt_address`) as a second check | The address tilt already includes about 5–10° away from the target from the grip. | Medium |
| `shoulder_turn_est` → limited_turn | < 70° (severity × 0.6) | < 65°, keep × 0.6, and only from face-on video | MediaPipe world-landmark depth is weak. DTL depth runs along the target line, where yaw is least reliable. | Low |

General: when a metric is implausible (spine bend at address < 10° or > 60°, |path_offset| > 1 TL,
shoulder turn > 140°), suppress the fault and show a filming hint instead. In 2D, a bad camera angle is the most common "fault".

## 3. Faults the app should detect but doesn't yet

| Fault | View | Measurement needed | Feasible now? |
|---|---|---|---|
| Upper-body lunge / head past the ball at impact | Face-on | `head_ahead_impact` is already computed but no fault uses it. Flag at about > 0.10 TL toward the target. Reuse the reverse_tilt_impact content or add a fault. | Yes |
| Reverse spine angle at the top | Face-on | `spine_tilt_top` (same `spineTilt` as impact, at the top frame). Negative = tilted toward the target. Better reverse-pivot signal than head movement. | Yes |
| Chicken wing (lead arm bends after impact) | Face-on | Lead elbow angle about 0.05–0.1 s after impact (P8). Flag < 140°. | Yes, if wrists are tracked through the blur |
| Flying trail elbow at the top | DTL | Trail elbow x vs. the hands/torso line at the top (elbow well behind and above the hands). | Probably; the trail elbow is visible from DTL |
| Lead leg not posting (no lead-leg straightening through impact) | Face-on or DTL | Lead knee angle address → impact. | Yes |
| Forward shaft lean / hands behind the ball at impact (flip) | Face-on | Hand x vs. lead-hip x at impact as a proxy. Real shaft lean needs club detection. | Proxy yes; true value needs the club |
| Takeaway too far inside or outside | DTL | Hand path in the first ~25% of the backswing relative to the address hand line. | Yes |
| Stance width / ball position | Face-on | Ankle spread / shoulder width at address. Ball position needs ball detection. | Stance yes; ball no |
| Overswing (club past parallel) | Face-on or DTL | Club shaft angle at the top. Needs club-shaft line detection. | Needs club detection |
| Casting / early release | Face-on | Lead arm–shaft angle at lead-arm-parallel in the downswing. Needs club detection and ≥ 120 fps. | Needs club + high fps |
| Laid off / across the line at the top | DTL | Shaft direction at the top vs. the target line. Needs club detection and the camera exactly on the hand line. | Needs club |
| Aim and alignment | DTL, camera on the target line behind the hands | Feet/hip/shoulder line vs. the camera axis. Needs a known camera alignment. | Only with strict filming setup |
| Sequencing (pelvis before thorax in transition) | Face-on, ≥ 120 fps | Timing of peak pelvis vs. shoulder rotation speed. 3D yaw is too noisy today. | Low confidence |
| Grip (weak or strong) | Close-up photo at address | Hand landmarks (MediaPipe Hands) on a still frame. | Possible as a separate still-photo check |

## 4. What a coach needs that one phone camera can't give

- **Clubface angle and club path in degrees** at impact. These two numbers decide where the ball starts and curves. Pose landmarks can only infer path from the hands. Fix: let the user enter launch-monitor numbers (face, path, attack angle, club and ball speed, spin) the same way they enter Arccos stats.
- **Strike location on the face**: impact tape or foot spray, or a launch monitor.
- **Low point and divot position**: needs ball/ground video near the ball, or the user noting divot start relative to the ball.
- **True 3D rotation**: pelvis and thorax turn, side bend and their speeds. A single 2D view only gives estimates. Two synced cameras or a 3D system are needed.
- **Pressure and force** (ground reaction forces, pressure shift timing). Hip movement is only a proxy for weight shift.
- **Wrist conditions**: lead-wrist flexion and extension (cupped or bowed) at the top and impact. These need close-up, high-frame-rate video, and wrist landmarks blur at impact.
- **Club speed and ball flight**: a launch monitor, or Arccos club distances as a rough check.
- **Anything at impact at 30 fps**: the club moves roughly 1 m between frames with a driver. Impact positions are approximate unless filmed at 120–240 fps.
- **Context**: club, lie, intent (full shot vs. knockdown), fatigue. Today a session doesn't know which club was used. A simple club tag per session would let thresholds depend on the club (driver vs. iron posture, tilt and tempo).
- **Short game and putting technique**: the plan weights practice toward them from strokes gained, but the app does not analyse those strokes.

## 5. Top recommendations (in order)

1. **Rank by root cause, not by severity alone** (done in `priorities()` / `practicePlan()`). Fixing standing up in the backswing first usually shrinks early extension and the flip that follow.
2. **Make early extension less trigger-happy.** Raise the `spine_loss_impact` trigger to about 6° and the `pelvis_to_ball` trigger to about 0.08 TL, and lean on pelvis movement as the main signal. It is the most common fault the app reports, so false positives here cost the most trust.
3. **Make tempo frame-rate aware** (wider band or a warning below 60 fps, ≥ 5 swings for consistency). Today a 30 fps clip can flip between "good" and "quick" on a single frame.
4. **Use measurements that already exist**: `head_ahead_impact` (lunge) and a new `spine_tilt_top` (reverse pivot), plus gating trail-knee and stuck-inside on related faults. Also check why the synthetic face-on clean swing flags two faults.
5. **Add a club tag per session and a launch-monitor / impact entry screen** (face, path, strike), entered by the user like Arccos stats. This lets thresholds depend on the club and fills the biggest gap a single camera leaves (face and path).
