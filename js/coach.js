// Coaching library: what each fault is, why it costs shots, and exactly how to fix it.
// Each drill lists reps so it can go straight into a practice plan.

export const FAULTS = {
  early_extension: {
    name: 'Early extension (losing posture through impact)',
    area: 'Posture', view: 'dtl',
    what: 'Your hips move toward the ball and your spine stands up during the downswing, so at impact you are taller and closer to the ball than at address.',
    flight: 'Blocks and hooks (hands flip to save it), thin and fat strikes, heel contact, loss of speed. One of the most common amateur faults.',
    causes: [
      'Limited hip internal rotation or tight hip flexors: the body stands up to make room for the arms.',
      'Starting the downswing with the upper body or arms, so the hips thrust forward to make space.',
      'Weak glutes and core: the posture cannot be held under speed.',
      'Ball too close at address, or a stance that is too upright to begin with.',
    ],
    checkpoints: [
      'Down-the-line: draw a vertical line touching your backside at address. At impact your backside should still touch that line (the "tush line").',
      'Belt buckle should face the ball at the top and point left of target (for a right-hander) at impact, not toward the ball.',
      'Spine bend at impact within about 5° of address.',
    ],
    feels: [
      'Feel your trail hip pocket goes back and behind you through impact, not toward the ball.',
      '"Sit into" your lead heel to start the downswing, then turn.',
      'Chest stays "over the ball" longer than feels natural.',
    ],
    drills: [
      { name: 'Chair / wall tush drill', how: 'Set up with your backside lightly touching a chair back or wall. Make half swings keeping contact through impact; the lead glute should slide along the wall as you turn through.', reps: '3 sets × 10 slow swings, then 10 balls' },
      { name: 'Alignment-stick hip check', how: 'Push an alignment stick in the ground just outside your trail hip at address. Swing so the hip does not touch the stick in the downswing.', reps: '20 balls at 70% speed' },
      { name: 'Lead-heel squat start', how: 'From the top, pause, feel a small squat into the lead heel (knees out), then rotate. Exaggerate the "sit" at first.', reps: '15 pause swings, then 15 normal' },
      { name: 'Mobility: 90/90 hip switches + glute bridges', how: 'Hip internal rotation and glute strength are the physical fix. Do daily.', reps: '2 × 10 each side, daily' },
    ],
    progression: 'Slow motion with no ball → half swings with ball → full swings at 70% → full speed. Re-film every 2 weeks.',
    verify: 'Pelvis movement toward the ball under 0.06 torso-lengths and spine loss at impact under 4°.',
    stats: ['sg_approach', 'sg_tee', 'miss_right', 'miss_left'],
    statNote: 'Usually shows as two-way misses and poor strike: approach strokes gained and inconsistent driver dispersion.',
  },
  posture_loss_backswing: {
    name: 'Standing up in the backswing',
    area: 'Posture', view: 'dtl',
    what: 'Your spine angle gets more upright on the way to the top, so you have to "find" the bend again coming down, and usually you never fully do.',
    flight: 'Thin and topped shots, inconsistent low point, flat swing plane leading to hooks or blocks.',
    causes: [
      'Lifting the arms instead of turning the chest.',
      'Trail knee straightening too much, which lets the pelvis stand up.',
      'Trying to make a longer backswing than your flexibility allows.',
    ],
    checkpoints: [
      'Head height at the top should be the same as or slightly lower than address.',
      'Spine bend at the top within about 3° of address.',
      'Trail knee keeps some flex at the top.',
    ],
    feels: [
      'Turn your chest "down and around": the lead shoulder works down toward the ball, not level.',
      'Keep your trail-side pocket "back" and your chest over your toes at the top.',
      'Shorter backswing, same turn.',
    ],
    drills: [
      { name: 'Club across the chest turns', how: 'Hold a club across your chest in posture. Turn so the club points at the ball on the backswing (lead shoulder down). Keep bend.', reps: '3 × 10 daily' },
      { name: 'Head against a wall', how: 'Set up with your forehead lightly against a wall (or a towel on it). Make backswings keeping contact; the head should not rise off it.', reps: '2 × 10' },
      { name: 'Three-quarter swing ball striking', how: 'Hit balls with hands only reaching shoulder height. Focus purely on keeping bend.', reps: '30 balls with a 7-iron' },
    ],
    progression: 'Body-only turns → three-quarter swings → full swings. Work on this before early extension: fixing the top usually helps impact.',
    verify: 'Spine loss at the top under 3° on every swing.',
    stats: ['sg_approach'],
    statNote: 'Affects strike quality most, so approach strokes gained and greens hit.',
  },
  over_the_top: {
    name: 'Over the top (out-to-in path)',
    area: 'Swing path', view: 'dtl',
    what: 'From the top, your hands and club move out toward the ball before they come down, so the club approaches from outside the target line.',
    flight: 'Slices and pulls. A weak fade with the driver, pulls with irons, and glancing contact that costs distance.',
    causes: [
      'Starting the downswing with the shoulders and arms instead of the lower body.',
      'Open clubface at the top: you subconsciously swing left to keep the ball from going right.',
      'Ball too far forward, or aiming right and then "throwing" the club at the target.',
      'Weak grip (hands turned too far toward the target).',
    ],
    checkpoints: [
      'Down-the-line, hands in the downswing drop at or under the backswing path.',
      'At lead-arm-parallel in the downswing, the shaft points at or just outside the ball, not at your feet.',
      'Trail elbow works in front of the trail hip early in the downswing.',
    ],
    feels: [
      'Start down with the lower body: lead hip turns and bumps toward the target while your back still faces the target.',
      'Trail elbow drops into your trail pocket.',
      'Feel like you swing "out to right field" (for a right-hander); on video it will look neutral.',
    ],
    drills: [
      { name: 'Headcover / box outside the ball', how: 'Place a headcover 3–4 inches outside and slightly behind the ball. Hit balls without touching it. An over-the-top swing hits the headcover.', reps: '3 sets × 10 balls with a 7-iron' },
      { name: 'Pump drill', how: 'Swing to the top, pump the hands down to hip height twice feeling the trail elbow come into the side, then hit.', reps: '20 balls' },
      { name: 'Feet-together swings', how: 'Feet together removes the upper-body lunge. Half to three-quarter swings.', reps: '20 balls' },
      { name: 'Grip and face check', how: 'Turn your lead hand so you see 2–3 knuckles; at the top the lead wrist should be flat or slightly bowed, not cupped.', reps: 'Check every practice session' },
    ],
    progression: 'Drills with a mid-iron, then hybrid, then driver. Expect the ball to start right and draw or go right at first: that means the path is fixed and the face is next.',
    verify: 'Hand-path offset at or below 0 (hands match or drop under the backswing path).',
    stats: ['miss_right', 'sg_tee', 'fairways'],
    statNote: 'Arccos usually shows it as a right miss with driver (for a right-hander) and lower fairways hit; pulls with short irons.',
  },
  stuck_inside: {
    name: 'Stuck / too far from the inside',
    area: 'Swing path', view: 'dtl',
    what: 'Your hands drop well under the backswing path and behind you, so the club comes from too far inside.',
    flight: 'Blocks right and snap hooks left, fat shots, especially with the driver.',
    causes: [
      'Too much lower-body slide with not enough rotation.',
      'Early extension: the body moves toward the ball and the arms get trapped behind.',
      'Overdoing "drop it in the slot" feels.',
    ],
    checkpoints: [
      'Hands in front of the chest at impact, not behind the trail hip.',
      'Chest open about 30–40° at impact while hips are open about 40–50°.',
    ],
    feels: [
      'Keep rotating your chest through the ball: belt buckle and sternum toward the target at the finish.',
      'Arms stay in front of your chest; the body pulls them through.',
    ],
    drills: [
      { name: 'Split-hand drill', how: 'Hands 3 inches apart on the grip, hit half shots. You can only strike it if arms stay in front of the body.', reps: '20 balls' },
      { name: 'Hold-the-finish turns', how: 'Make full swings and hold the finish 3 seconds with your chest facing left of the target.', reps: '20 balls' },
    ],
    progression: 'Usually solved together with early extension. Fix posture first.',
    verify: 'Hand-path offset between −0.25 and 0.',
    stats: ['miss_right', 'miss_left', 'sg_tee'],
    statNote: 'Two-way miss with driver in Arccos dispersion.',
  },
  tempo_quick: {
    name: 'Quick, rushed backswing',
    area: 'Tempo', view: 'any',
    what: 'Your backswing is short in time relative to your downswing. Tour players are remarkably consistent at about 3:1 backswing:downswing.',
    flight: 'Inconsistent contact, poor sequencing (arms beat the body), pulls and hooks under pressure.',
    causes: ['Anxiety or trying to hit it hard.', 'Picking the club up with the hands.', 'No pause in transition.'],
    checkpoints: ['Backswing about 0.75–1.0 s for most amateurs, downswing about 0.25–0.33 s.'],
    feels: ['Count "one-two-three" on the way back and "four" through impact.', 'Feel the club "set" at the top before starting down.'],
    drills: [
      { name: 'Metronome tempo', how: 'Use a metronome app at about 72–80 bpm. Start back on beat 1, reach the top on beat 3 and impact on beat 4.', reps: '30 balls' },
      { name: 'Pause at the top', how: 'Make full swings with a full one-second pause at the top.', reps: '15 balls, then 15 normal' },
    ],
    progression: 'Metronome on the range, then the count in your head on the course.',
    verify: 'Tempo ratio between 2.7 and 3.3.',
    stats: ['sg_tee', 'sg_approach'],
    statNote: 'Shows up as a wider driver dispersion.',
  },
  tempo_slow: {
    name: 'Very slow backswing',
    area: 'Tempo', view: 'any',
    what: 'Your backswing takes much longer than your downswing ratio needs. It can cost stored energy and rhythm.',
    flight: 'Loss of distance, "hit from the top" casting.',
    causes: ['Overthinking positions.', 'Swing thoughts that over-control the takeaway.'],
    checkpoints: ['Tempo ratio around 3:1.'],
    feels: ['Swing back with the same pace you walk; one continuous motion.'],
    drills: [{ name: 'Continuous swings', how: 'Swing back and through repeatedly without stopping, like a pendulum, then hit one.', reps: '10 rounds of 3 swings + 1 ball' }],
    progression: 'Range then course.',
    verify: 'Tempo ratio under 3.5.',
    stats: ['sg_tee'],
    statNote: 'Check driving distance in Arccos.',
  },
  tempo_inconsistent: {
    name: 'Inconsistent backswing timing',
    area: 'Tempo', view: 'any',
    what: 'Your backswing length in time changes from swing to swing while your downswing stays the same. The variance is in the backswing.',
    flight: 'Inconsistent distance control, especially with irons and wedges.',
    causes: ['No consistent pre-shot routine.', 'Different backswing length on different swings.'],
    checkpoints: ['Backswing time within ±0.08 s across swings.'],
    feels: ['Same count every swing. Same pre-shot routine every swing.'],
    drills: [
      { name: 'Routine + count', how: 'Build a 15-second routine: behind the ball, one rehearsal, step in, two looks, go. Use the "one-two-three-four" count.', reps: 'Every ball for one full session' },
      { name: 'Metronome block', how: 'Metronome at one tempo for a full bucket.', reps: '40 balls' },
    ],
    progression: 'Groove it on the range, then use the count on the course.',
    verify: 'Backswing time standard deviation under 0.08 s.',
    stats: ['sg_approach'],
    statNote: 'Approach proximity and distance control.',
  },
  setup_upright: {
    name: 'Too upright at address',
    area: 'Setup', view: 'dtl',
    what: 'You do not bend from the hips enough at address, so the arms have no room and the swing gets flat or steep to compensate.',
    flight: 'Heel strikes, thin shots, inconsistent low point.',
    causes: ['Bending from the waist or knees instead of the hips.', 'Standing too close to the ball.'],
    checkpoints: ['Spine about 30–40° from vertical with an iron.', 'Arms hang straight down from the shoulders; hands about a fist and a half from the thighs.'],
    feels: ['Push your backside back until your weight is over the balls of your feet, then let the arms hang.'],
    drills: [{ name: 'Club down the spine', how: 'Hold a club along your back touching head, upper back and tailbone. Hinge from the hips until the arms hang free.', reps: 'Before every session' }],
    progression: 'Setup check every ball until it is automatic.',
    verify: 'Spine bend at address 28–42°.',
    stats: ['sg_approach'],
    statNote: 'Strike quality.',
  },
  setup_hunched: {
    name: 'Too bent over at address',
    area: 'Setup', view: 'dtl',
    what: 'Very large forward bend at address. It restricts the turn and often leads to standing up during the swing.',
    flight: 'Steep swing, fat shots, toe strikes.',
    causes: ['Ball too far away.', 'Rounded upper back.'],
    checkpoints: ['Spine about 30–40° from vertical with an iron.'],
    feels: ['Stand taller and closer; chest proud.'],
    drills: [{ name: 'Club down the spine', how: 'Same as above, set the angle and keep a straight spine.', reps: 'Before every session' }],
    progression: 'Setup check every ball.',
    verify: 'Spine bend at address 28–42°.',
    stats: ['sg_approach'],
    statNote: 'Strike quality.',
  },
  head_dip: {
    name: 'Head dips toward the ground',
    area: 'Posture', view: 'dtl',
    what: 'Your head drops noticeably from address to impact. Some lowering is normal and powerful; a lot means the body is compensating vertically.',
    flight: 'Fat shots, steep angle of attack with driver.',
    causes: ['Squatting too much in transition.', 'Compensating for standing up in the backswing.'],
    checkpoints: ['Head lowers less than about an inch or two from address to impact.'],
    feels: ['Feel your chest stays the same height; the turn moves you, not a squat.'],
    drills: [{ name: 'Head against a wall (downswing)', how: 'Forehead lightly on a towel against a wall, slow downswings without dropping off it.', reps: '2 × 10' }],
    progression: 'Often shrinks on its own once backswing posture is fixed.',
    verify: 'Head drop under 0.08 torso-lengths.',
    stats: ['sg_approach'],
    statNote: 'Fat shots show as short approach misses in Arccos.',
  },
  head_rise: {
    name: 'Head rises through impact',
    area: 'Posture', view: 'dtl',
    what: 'Your head moves up by impact. This usually goes with early extension.',
    flight: 'Thin and topped shots.',
    causes: ['Standing up to make room for the arms (early extension).', 'Looking up early to see the ball.'],
    checkpoints: ['Head height at impact the same as at address.'],
    feels: ['Look at the back of the ball until after it is gone.'],
    drills: [{ name: 'Coin drill', how: 'Put a coin under the ball. Keep looking at the coin after impact for a full second.', reps: '20 balls' }],
    progression: 'Fix together with early extension.',
    verify: 'Head rise under 0.08 torso-lengths.',
    stats: ['sg_approach'],
    statNote: 'Thin strikes go long and low.',
  },
  head_toward_ball: {
    name: 'Head moves toward the ball',
    area: 'Posture', view: 'dtl',
    what: 'Your head moves toward the ball by impact, usually with the hips moving in too.',
    flight: 'Shanks and heel strikes.',
    causes: ['Weight on the toes.', 'Early extension.'],
    checkpoints: ['Weight over the middle of the feet at address and impact.'],
    feels: ['Pressure in the heels through impact.'],
    drills: [{ name: 'Toes-up drill', how: 'Place a thin board or club under the balls of your feet so your toes are slightly raised. Hit half shots.', reps: '20 balls' }],
    progression: 'Fix with early extension.',
    verify: 'Head move toward ball under 0.1 torso-lengths.',
    stats: ['sg_approach'],
    statNote: 'Heel and shank misses.',
  },
  trail_knee_straightens: {
    name: 'Trail knee straightens in the backswing',
    area: 'Pivot', view: 'dtl',
    what: 'Your trail leg locks out at the top. Some straightening helps the hips turn; too much lets the pelvis stand up and lose posture.',
    flight: 'Reverse pivot, thin shots, loss of power.',
    causes: ['Over-turning the hips.', 'Limited hip mobility.'],
    checkpoints: ['Trail knee keeps some flex at the top; it does not need to be rigid.'],
    feels: ['Trail knee stays pointed slightly at the ball, pressure on the inside of the trail foot.'],
    drills: [{ name: 'Ball under trail foot', how: 'Place a golf ball under the outside of your trail foot. Make backswings feeling pressure on the inside of the foot.', reps: '20 swings, 20 balls' }],
    progression: 'Combine with posture drills.',
    verify: 'Trail knee straightens less than 12°.',
    stats: ['sg_approach'],
    statNote: 'Strike quality.',
  },
  hip_sway: {
    name: 'Hip sway away from the target',
    area: 'Pivot', view: 'fo',
    what: 'Your hips slide away from the target in the backswing instead of turning. You then have to slide back to hit the ball.',
    flight: 'Fat shots, inconsistent low point, loss of power.',
    causes: ['Trying to "load" by shifting rather than turning.', 'Weak trail-side glute.'],
    checkpoints: ['Face-on: the trail hip stays roughly over or inside the trail foot at the top.'],
    feels: ['Turn your trail hip pocket behind you, like closing a car door with your backside.'],
    drills: [
      { name: 'Stick outside the trail hip', how: 'Alignment stick in the ground just outside your trail hip at address. Turn back without touching it.', reps: '3 × 10 balls' },
      { name: 'Trail-foot flare', how: 'Flare your trail foot out about 20° to make turning easier.', reps: 'Try for a session' },
    ],
    progression: 'Slow turns then full swings.',
    verify: 'Hip sway at the top under 0.12 torso-lengths.',
    stats: ['sg_approach'],
    statNote: 'Fat and thin shots: approach strokes gained.',
  },
  head_sway: {
    name: 'Head sways away from the target',
    area: 'Pivot', view: 'fo',
    what: 'Your head moves a lot away from the target in the backswing. A little is fine; a lot makes the low point hard to repeat.',
    flight: 'Fat and thin shots.',
    causes: ['Swaying instead of turning.'],
    checkpoints: ['Head moves no more than about its own width in the backswing.'],
    feels: ['Turn around your spine like a barber pole.'],
    drills: [{ name: 'Shadow drill', how: 'Face-on with the sun behind you, watch your head shadow stay inside a marked circle during the backswing.', reps: '20 swings' }],
    progression: 'Then hit balls.',
    verify: 'Head sway under 0.18 torso-lengths.',
    stats: ['sg_approach'],
    statNote: 'Strike quality.',
  },
  reverse_pivot: {
    name: 'Reverse pivot',
    area: 'Pivot', view: 'fo',
    what: 'Your upper body leans toward the target in the backswing, then away from it in the downswing: weight goes the wrong way.',
    flight: 'Weak slices, tops, fat shots, big loss of distance.',
    causes: ['Trying to keep the head still too rigidly.', 'Lifting the arms without turning.'],
    checkpoints: ['At the top the sternum is slightly behind the ball (away from target).'],
    feels: ['Load into the trail heel; let the head move slightly back with the turn.'],
    drills: [{ name: 'Step drill', how: 'Start with feet together, step the lead foot toward the target as you start down, and hit.', reps: '20 balls' }],
    progression: 'Step drill → normal stance.',
    verify: 'No head movement toward the target in the backswing.',
    stats: ['sg_tee', 'miss_right'],
    statNote: 'Short, weak drives.',
  },
  hanging_back: {
    name: 'Hanging back (no shift to the lead side)',
    area: 'Pivot', view: 'fo',
    what: 'At impact your hips have not moved toward the target. Good players have most of their pressure on the lead side by impact.',
    flight: 'Fat and thin shots, flips, high weak shots, inconsistent low point.',
    causes: ['Trying to lift the ball into the air.', 'Upper body starts the downswing.'],
    checkpoints: ['At impact the lead hip is over or slightly outside the lead foot.'],
    feels: ['Start down by shifting pressure into the lead foot, then turn.'],
    drills: [
      { name: 'Step-through drill', how: 'After impact, walk your trail foot through toward the target.', reps: '20 balls' },
      { name: 'Towel behind the ball', how: 'Towel 4 inches behind the ball. Hit without touching it: forces low point forward.', reps: '20 balls' },
    ],
    progression: 'Irons first; driver later.',
    verify: 'Hip slide at impact 0.05–0.3 torso-lengths toward the target.',
    stats: ['sg_approach'],
    statNote: 'Fat approach shots.',
  },
  hip_slide: {
    name: 'Excessive hip slide',
    area: 'Pivot', view: 'fo',
    what: 'Your hips slide far toward the target instead of turning, which gets the club stuck behind you.',
    flight: 'Blocks and hooks.',
    causes: ['Overdone "bump" feels.'],
    checkpoints: ['Lead hip just outside the lead foot at impact, not well past it.'],
    feels: ['Bump then turn: lead hip goes back and around after the initial shift.'],
    drills: [{ name: 'Stick outside lead hip', how: 'Alignment stick just outside the lead hip; turn through without bumping it hard.', reps: '20 balls' }],
    progression: 'Half swings then full.',
    verify: 'Hip slide under 0.35 torso-lengths.',
    stats: ['miss_right', 'miss_left'],
    statNote: 'Two-way miss.',
  },
  finish_on_back_foot: {
    name: 'Finishing on the back foot',
    area: 'Pivot', view: 'fo',
    what: 'At the finish your weight has not reached the lead side.',
    flight: 'Loss of power and inconsistent strike.',
    causes: ['Hanging back.', 'Off-balance swing that is too hard.'],
    checkpoints: ['Finish fully on the lead foot, trail toe only touching, belt buckle to the target.'],
    feels: ['Hold a balanced finish for 3 seconds on every shot.'],
    drills: [{ name: 'Hold the finish', how: 'Every ball, hold your finish 3 seconds. If you can\'t, you swung too hard.', reps: 'Whole session' }],
    progression: 'Make it part of your routine.',
    verify: 'Hips at least 60% of the way to the lead foot at the finish.',
    stats: ['sg_tee'],
    statNote: 'Driving distance.',
  },
  lead_arm_collapse: {
    name: 'Lead arm collapses at the top',
    area: 'Arms', view: 'fo',
    what: 'Your lead arm bends a lot at the top. It shrinks the arc and makes the swing length vary.',
    flight: 'Loss of distance, inconsistent strike.',
    causes: ['Overswinging beyond your turn.', 'Grip pressure too light at the top.'],
    checkpoints: ['Lead arm fairly straight (not rigid), roughly 160–180°.'],
    feels: ['Wide, not long: feel hands push away from your chest.'],
    drills: [{ name: 'Three-quarter "width" swings', how: 'Stop the backswing when the lead arm wants to bend; that\'s your full swing for now.', reps: '30 balls' }],
    progression: 'Add turn (mobility) to get length back.',
    verify: 'Lead arm angle at top over 150°.',
    stats: ['sg_tee'],
    statNote: 'Driving distance.',
  },
  reverse_tilt_impact: {
    name: 'Upper body ahead of the ball at impact',
    area: 'Pivot', view: 'fo',
    what: 'At impact your upper body leans toward the target. Good players have the sternum behind the ball with spine tilted away from the target.',
    flight: 'Steep strikes, pulls, low drives with lots of spin.',
    causes: ['Lunging with the upper body.', 'Ball too far back.'],
    checkpoints: ['At impact the spine tilts away from the target about 10–25°, head behind the ball.'],
    feels: ['Hips go toward the target, head stays back.'],
    drills: [{ name: 'Tee-forward driver drill', how: 'With driver, a second tee 4 inches in front of the ball. Hit up through both: you must stay behind it.', reps: '20 balls' }],
    progression: 'Driver first.',
    verify: 'Spine tilt at impact away from the target.',
    stats: ['sg_tee'],
    statNote: 'Driving distance and launch.',
  },
  limited_turn: {
    name: 'Limited shoulder turn (estimate)',
    area: 'Pivot', view: 'any',
    what: 'Your estimated shoulder turn at the top is below a full turn. This is an estimate from a single camera, so treat it as a hint.',
    flight: 'Loss of distance; arms take over.',
    causes: ['Thoracic spine mobility.', 'Restricting the hip turn too much.'],
    checkpoints: ['Back to the target at the top: about 85–90° shoulder turn.'],
    feels: ['Let your lead heel come up slightly if needed; turn your back to the target.'],
    drills: [{ name: 'Open-book T-spine stretch', how: 'Lie on your side, knees bent, rotate the top arm open.', reps: '2 × 10 each side, daily' }],
    progression: 'Mobility first, then swing.',
    verify: 'Estimated shoulder turn over 80°.',
    stats: ['sg_tee'],
    statNote: 'Driving distance.',
  },
};

// ---------- Course stats (entered from Arccos) ----------
export const STAT_FIELDS = [
  { id: 'handicap', label: 'Handicap', step: 0.1 },
  { id: 'avg_score', label: 'Average score', step: 0.1 },
  { id: 'sg_tee', label: 'Strokes gained: driving', step: 0.1, sg: true },
  { id: 'sg_approach', label: 'Strokes gained: approach', step: 0.1, sg: true },
  { id: 'sg_short', label: 'Strokes gained: chipping', step: 0.1, sg: true },
  { id: 'sg_putting', label: 'Strokes gained: putting', step: 0.1, sg: true },
  { id: 'fairways', label: 'Fairways hit %', step: 1 },
  { id: 'miss_left', label: 'Driver miss left %', step: 1 },
  { id: 'miss_right', label: 'Driver miss right %', step: 1 },
  { id: 'gir', label: 'Greens in regulation %', step: 1 },
  { id: 'putts', label: 'Putts per round', step: 0.1 },
  { id: 'up_down', label: 'Up & down %', step: 1 },
  { id: 'drive_dist', label: 'Driving distance (yd)', step: 1 },
];

const SG_NAMES = { sg_tee: 'Driving', sg_approach: 'Approach', sg_short: 'Chipping', sg_putting: 'Putting' };

// Turn the latest swing faults + course stats into a ranked list of priorities.
export function priorities(faults, stats = {}, handed = 'right') {
  const out = faults.map(f => {
    const lib = FAULTS[f.id] || {};
    let score = f.severity * 10;
    const why = [];
    const sgs = (lib.stats || []).filter(s => SG_NAMES[s] && Number.isFinite(stats[s]));
    for (const s of sgs) if (stats[s] < 0) { score += Math.min(4, -stats[s] * 2); why.push(`${SG_NAMES[s]} strokes gained is ${stats[s]}`); }
    // directional misses: right-hander's slice = right; mirror for lefties
    const sliceSide = handed === 'left' ? 'miss_left' : 'miss_right', hookSide = handed === 'left' ? 'miss_right' : 'miss_left';
    if (f.id === 'over_the_top' && stats[sliceSide] > 25) { score += 3; why.push(`${stats[sliceSide]}% of drives miss ${sliceSide === 'miss_right' ? 'right' : 'left'}, the classic over-the-top miss`); }
    if (['early_extension', 'stuck_inside', 'hip_slide'].includes(f.id) && stats[sliceSide] > 20 && stats[hookSide] > 20) { score += 2; why.push('Arccos shows a two-way miss with the driver'); }
    return { ...f, score: +score.toFixed(1), why };
  });
  return out.sort((a, b) => b.score - a.score);
}

// Where are strokes being lost? Plain-language advice from strokes gained.
export function courseInsights(stats = {}) {
  const sg = Object.keys(SG_NAMES).filter(k => Number.isFinite(stats[k])).map(k => ({ k, v: stats[k], name: SG_NAMES[k] }));
  const notes = [];
  if (sg.length) {
    sg.sort((a, b) => a.v - b.v);
    const worst = sg[0];
    notes.push(`Biggest leak: ${worst.name} (${worst.v > 0 ? '+' : ''}${worst.v} strokes per round against your handicap benchmark in Arccos).`);
    if (worst.k === 'sg_putting' || worst.k === 'sg_short')
      notes.push(`Your swing is not your biggest lever right now. Put at least 40% of practice time into ${worst.name.toLowerCase()}.`);
    const best = sg[sg.length - 1];
    if (best.v > 0) notes.push(`Strength: ${best.name} (+${best.v}). Keep it sharp with maintenance practice.`);
  }
  if (Number.isFinite(stats.fairways) && stats.fairways < 45) notes.push(`Fairways hit is ${stats.fairways}%. A 3-wood or hybrid off tight tee shots may save more strokes than distance does.`);
  if (Number.isFinite(stats.putts) && stats.putts > 33) notes.push(`${stats.putts} putts per round: lag putting (3-putt avoidance) is usually the quickest win.`);
  if (Number.isFinite(stats.up_down) && stats.up_down < 30) notes.push(`Up-and-down ${stats.up_down}%: practise one reliable chip (a bump-and-run with an 8- or 9-iron) to more pins.`);
  return notes;
}

// Weekly practice plan from the top priorities and course stats.
export function practicePlan(prios, stats = {}, sessions = 3) {
  const top = prios.slice(0, 2).map(p => ({ p, lib: FAULTS[p.id] })).filter(x => x.lib);
  const sg = ['sg_putting', 'sg_short'].filter(k => Number.isFinite(stats[k]) && stats[k] < -0.5);
  const plan = [];
  for (let d = 0; d < sessions; d++) {
    const blocks = [];
    if (top[0]) blocks.push({ mins: 10, text: `Warm-up + ${top[0].lib.drills[0].name}: ${top[0].lib.drills[0].reps}` });
    if (top[0] && top[0].lib.drills[1]) blocks.push({ mins: 15, text: `${top[0].lib.drills[1].name}: ${top[0].lib.drills[1].reps}` });
    if (top[1]) blocks.push({ mins: 10, text: `${top[1].lib.drills[d % top[1].lib.drills.length].name}: ${top[1].lib.drills[d % top[1].lib.drills.length].reps}` });
    if (sg.includes('sg_putting')) blocks.push({ mins: 15, text: 'Putting: 10 lag putts from 30–40 ft to a 3-ft circle, then 25 makes in a row from 3 ft' });
    if (sg.includes('sg_short')) blocks.push({ mins: 15, text: 'Chipping: 20 bump-and-runs to 3 different pins, then 10 from rough' });
    blocks.push({ mins: 10, text: 'Transfer: hit 10 balls with full routine, changing club and target every ball (play the course in your head)' });
    if (d === sessions - 1) blocks.push({ mins: 5, text: 'Film 5 swings from the same angle and re-run the analysis' });
    plan.push({ day: d + 1, blocks });
  }
  return plan;
}

// Club recommendation from rangefinder distance + Arccos smart distances.
export function pickClub(distance, clubs, { elevation = 0, wind = 0, temp = 70 } = {}) {
  // Rules of thumb: 1 yd per 1 yd elevation; headwind costs ~1% per mph, tailwind gives ~0.5%; ~2 yd per 10°F from 70°F.
  let adj = distance + elevation;
  adj *= wind > 0 ? 1 + wind * 0.01 : 1 + wind * 0.005;
  adj += (70 - temp) / 10 * 2;
  adj = Math.round(adj);
  const list = (clubs || []).filter(c => c.carry > 0).sort((a, b) => a.carry - b.carry);
  const pick = list.find(c => c.carry >= adj) || list[list.length - 1];
  const smaller = list[list.indexOf(pick) - 1];
  return { playsLike: adj, pick, alt: smaller && adj - smaller.carry <= 4 ? smaller : null };
}

export const DEFAULT_CLUBS = ['Driver', '3W', '5W', 'Hybrid', '4i', '5i', '6i', '7i', '8i', '9i', 'PW', 'GW', 'SW', 'LW']
  .map(club => ({ club, carry: '', total: '' }));

// Human labels for metrics
export const METRIC_INFO = {
  tempo: { label: 'Tempo (back:down)', unit: ':1', good: [2.7, 3.3] },
  backswing_s: { label: 'Backswing time', unit: ' s' },
  downswing_s: { label: 'Downswing time', unit: ' s' },
  spine_address: { label: 'Spine bend at address', unit: '°', good: [28, 42] },
  spine_top: { label: 'Spine bend at top', unit: '°' },
  spine_impact: { label: 'Spine bend at impact', unit: '°' },
  spine_loss_top: { label: 'Posture lost by top', unit: '°', good: [-3, 3] },
  spine_loss_impact: { label: 'Posture lost by impact', unit: '°', good: [-4, 4] },
  pelvis_to_ball: { label: 'Pelvis toward ball', unit: ' TL', good: [-0.1, 0.06] },
  head_down_impact: { label: 'Head drop at impact', unit: ' TL', good: [-0.08, 0.08] },
  head_to_ball_impact: { label: 'Head toward ball', unit: ' TL', good: [-0.1, 0.1] },
  path_offset: { label: 'Downswing hand path', unit: ' TL', good: [-0.25, 0.05] },
  trail_knee_straighten: { label: 'Trail knee straightening', unit: '°', good: [-10, 12] },
  hip_sway_top: { label: 'Hip sway (backswing)', unit: ' TL', good: [-0.1, 0.12] },
  head_sway_top: { label: 'Head sway (backswing)', unit: ' TL', good: [-0.05, 0.18] },
  hip_slide_impact: { label: 'Hip shift at impact', unit: ' TL', good: [0.05, 0.35] },
  head_ahead_impact: { label: 'Head toward target at impact', unit: ' TL' },
  spine_tilt_impact: { label: 'Spine tilt away at impact', unit: '°', good: [8, 28] },
  lead_arm_top: { label: 'Lead arm at top', unit: '°', good: [150, 185] },
  finish_weight_lead: { label: 'Finish on lead side', unit: '', pct: true, good: [0.6, 1.3] },
  hand_height_top: { label: 'Hand height at top', unit: ' TL' },
  shoulder_turn_est: { label: 'Shoulder turn (est.)', unit: '°', good: [80, 110] },
  hip_turn_est: { label: 'Hip turn (est.)', unit: '°' },
  x_factor_est: { label: 'X-factor (est.)', unit: '°' },
};
