// Coaching library: what each fault is, why it costs shots, and exactly how to fix it.
// Each drill lists reps so it can go straight into a practice plan.
// Directions are written for a right-handed golfer; left-handers mirror left/right.
// Numbers given as "roughly" are coaching ranges, not tour averages: one 2D camera cannot measure them precisely.

export const FAULTS = {
  early_extension: {
    name: 'Early extension (losing posture through impact)',
    area: 'Posture', view: 'dtl',
    what: 'In the downswing your pelvis moves toward the ball and your spine stands up, so at impact you are taller and closer to the ball than at address. The arms lose their room and the hands have to flip or hold off to find the ball.',
    flight: 'Blocks right and quick hooks left (the hands flip to save it), heel strikes and the odd shank, thin and fat contact from a moving low point, and lost speed. With the driver it usually shows as a two-way miss.',
    causes: [
      'Posture already lost in the backswing (standing up at the top): check that first, it is often the real start of the chain.',
      'Limited lead-hip internal rotation: when the lead hip cannot rotate, the pelvis thrusts forward instead.',
      'Starting down with the upper body or arms, so the hips push toward the ball to make room.',
      'Weak glutes and core: the posture cannot be held under speed.',
      'Ball too close at address, or weight on the toes.',
    ],
    checkpoints: [
      'Down-the-line, mark a vertical line touching your backside at address. At impact the lead buttock should still be on or behind that line (the "tush line").',
      'Belt buckle points roughly away from the target at the top and is clearly open (left of target) at impact, with your backside still back.',
      'Spine bend at impact within roughly 6° of address; hip-to-ball distance about the same as at address (pelvis no more than about 0.08 torso-lengths closer).',
    ],
    feels: [
      'Through impact, your lead hip pocket moves back behind you, toward the tush line, as it turns.',
      'Start down with a small squat into the lead heel (knees slightly out), then turn: "sit, then spin".',
      'Chest stays down and covering the ball until the hands are past your lead thigh.',
    ],
    drills: [
      { name: 'Chair / wall tush drill', how: 'Set up with your backside lightly touching a chair back or wall. Swing back: the trail buttock stays on it. Swing through: the lead buttock moves onto the wall as you turn. If you lose contact, you extended early.', reps: '3 sets × 10 slow-motion swings without a ball, then 10 half-swing balls with the chair behind you' },
      { name: 'Lead-heel squat start', how: 'Swing to the top and pause for one second. Feel a small squat into the lead heel with the knees bowing out, then turn and hit. Exaggerate the sit at first; it shrinks at speed.', reps: '3 sets × 5 pause swings with a 7-iron, then 10 normal swings' },
      { name: 'Wall-at-the-toes check', how: 'Indoors, set up with your toes about one club grip-length from a wall (no ball, no club or a short training club). Make slow downswings: if your head or hips touch the wall, you moved toward the ball.', reps: '2 × 10 slow rehearsals, daily' },
      { name: 'Mobility: 90/90 hip switches + glute bridges', how: 'Lead-hip internal rotation and glute strength are the physical side of the fix. 90/90 switches slowly with a tall chest; bridges with a 2-second squeeze at the top.', reps: '2 × 10 each side, daily (at home, about 6 minutes)' },
    ],
    progression: 'Week 1: slow-motion chair drill, no ball. Week 2: half swings with the chair, then 7-iron at 70% speed. Week 3: full speed with the 7-iron, then hybrid and driver. Re-film down-the-line at the end of each week, same camera spot.',
    verify: 'Pelvis toward the ball under 0.08 torso-lengths and spine bend lost by impact under 6° on most swings in a filmed session.',
    stats: ['sg_approach', 'sg_tee', 'miss_right', 'miss_left'],
    statNote: 'Usually shows as a two-way driver miss (both left and right % high) and poor strike: negative strokes gained on approach and driving.',
  },
  posture_loss_backswing: {
    name: 'Standing up in the backswing',
    area: 'Posture', view: 'dtl',
    what: 'Your spine gets more upright on the way to the top, so you have to find the bend again coming down. Most players never fully do, and it starts a chain: standing up at the top leads to early extension, then a flip at impact.',
    flight: 'Thin and topped shots, a low point that moves around, and blocks or hooks when the body stalls and the hands take over.',
    causes: [
      'Lifting the arms instead of turning the chest.',
      'Trail knee straightening too much, which lets the pelvis stand up.',
      'Making a longer backswing than your turn allows: the body stands up to make room for the arms.',
      'Setting up too bent over (hunched): it is hard to hold an extreme angle.',
    ],
    checkpoints: [
      'Head height at the top about the same as or slightly lower than address.',
      'Spine bend at the top within roughly 3° of address.',
      'Trail knee keeps some flex at the top; trail hip pocket goes back, not up.',
    ],
    feels: [
      'Turn your chest "down and around": the lead shoulder works down toward the ball, not level with the ground.',
      'Trail hip pocket goes back and up behind you, so your backside stays on the tush line.',
      'Shorter backswing, same turn: stop where the bend starts to go.',
    ],
    drills: [
      { name: 'Club across the chest turns', how: 'Hold a club across your chest in golf posture. Turn back until the shaft points at the ball (lead shoulder down), keeping your backside on an imaginary wall. Hold the top 2 seconds.', reps: '3 × 10 slow turns, daily' },
      { name: 'Head-on-the-wall turns', how: 'Set up with your forehead lightly against a folded towel on a wall. Turn to the top without the head lifting off the towel or pressing harder into it.', reps: '2 × 10 backswings, daily' },
      { name: 'Three-quarter ball striking', how: 'Hit 7-irons with the hands only reaching shoulder height and a one-second hold at the top. Judge each ball by contact only.', reps: '3 sets × 10 balls with a 7-iron' },
    ],
    progression: 'Body-only turns (week 1) → three-quarter swings with a hold at the top (week 2) → full swings at 80% then full speed (week 3). Fix this before early extension: fixing the top usually removes half of the impact problem.',
    verify: 'Spine bend lost by the top under 3° on most swings in a filmed session.',
    stats: ['sg_approach'],
    statNote: 'Strike quality: shows up in approach strokes gained and greens hit more than in driving direction.',
  },
  over_the_top: {
    name: 'Over the top (out-to-in path)',
    area: 'Swing path', view: 'dtl',
    what: 'From the top, your hands and club move out toward the ball before they come down, so the club approaches from outside the target line.',
    flight: 'With an open face: slices and weak fades. With a square or closed face: pulls and pull-hooks. Glancing contact and high spin cost distance. Divots point left of the target.',
    causes: [
      'Starting the downswing with the shoulders and arms instead of the lower body.',
      'Open clubface at the top or a weak grip: you swing left to stop the ball going right. Fix the face and the path often follows.',
      'Ball too far forward, or shoulders aimed left at address.',
      'Upper body moving toward the target in the backswing (reverse pivot), so it has to fire out from the top.',
    ],
    checkpoints: [
      'Down-the-line, the hands in the early downswing are at or under the backswing path, never outside it.',
      'At lead-arm-parallel in the downswing, the butt of the club points at or just outside the ball line, not at your toes.',
      'Trail elbow works in front of the trail hip early in the downswing.',
      'Grip: you can see 2–3 knuckles on the lead hand; lead wrist flat or slightly bowed at the top, not cupped.',
    ],
    feels: [
      'Start down with the lower body: lead hip turns and shifts toward the target while your back still faces the target.',
      'Trail elbow drops toward your trail pocket before the shoulders turn.',
      'Swing "out to right field"; on video it will look close to neutral.',
    ],
    drills: [
      { name: 'Headcover gate outside the ball', how: 'Place a headcover about 3–4 inches outside the ball line and an inch or two behind the ball. Hit balls without touching it: an over-the-top swing hits the headcover.', reps: '3 sets × 10 balls with a 7-iron' },
      { name: 'Pump drill', how: 'Swing to the top, pump down to hip height feeling the trail elbow come into your side and your back still facing the target. Return to the top, then swing through and hit.', reps: '2 sets × 10 balls' },
      { name: 'Feet-together swings', how: 'Feet together removes the upper-body lunge from the top. Half to three-quarter swings; the ball should start right of target.', reps: '20 balls' },
      { name: 'Grip and face check', how: 'In a mirror: 2–3 knuckles of the lead hand visible at address, lead wrist flat or slightly bowed at the top. Film one swing face-on with the camera at hand height to check the top.', reps: 'Before every session' },
    ],
    progression: 'Drills with a mid-iron for 2 weeks, then hybrid, then driver. Expect the ball to start right and draw or block right at first: that means the path has changed and the face is next. Re-film down-the-line every 2 weeks.',
    verify: 'Hand-path offset at or below 0 (hands match or drop under the backswing path) on most swings in a filmed session.',
    stats: ['miss_right', 'sg_tee', 'fairways'],
    statNote: 'Arccos usually shows it as a high driver miss-right % (slice side) with lower fairways hit, and pulls with the short irons.',
  },
  stuck_inside: {
    name: 'Stuck / too far from the inside',
    area: 'Swing path', view: 'dtl',
    what: 'Your hands drop well under the backswing path and the body stops turning, so the club gets behind you and approaches from too far inside. Dropping the hands is fine on its own; it becomes "stuck" when the chest stalls.',
    flight: 'Blocks right and snap hooks left, fat shots, especially with the driver.',
    causes: [
      'Early extension: the pelvis moves toward the ball, the chest stalls and the arms get trapped behind.',
      'Too much lateral hip slide with not enough rotation.',
      'Overdoing "drop it in the slot" feels.',
    ],
    checkpoints: [
      'Hands in front of the chest at impact, not trailing behind the trail hip.',
      'At impact the hips are clearly open and the chest is slightly open to the target line (roughly: hips more open than chest).',
      'At lead-arm-parallel in the downswing the butt of the club points at the ball line, not well beyond it.',
    ],
    feels: [
      'Keep rotating your chest through the ball: sternum faces left of target at the finish.',
      'Arms stay in front of your chest; the turn pulls them through.',
      'Hands feel "higher and more in front" of you in the downswing.',
    ],
    drills: [
      { name: 'Inside gate', how: 'Place a headcover just inside the ball line, about 8 inches behind the ball. If the club comes from too far inside, it hits the headcover.', reps: '3 sets × 10 balls with a 7-iron' },
      { name: 'Split-hand drill', how: 'Hands about 3 inches apart on the grip, hit half shots. You can only strike it solidly if the arms stay in front of the body.', reps: '20 balls' },
      { name: 'Hold-the-finish turns', how: 'Full swings, hold the finish 3 seconds with your chest facing left of the target and weight on the lead foot.', reps: '20 balls' },
    ],
    progression: 'Usually solved together with early extension: fix posture first. Then mid-iron drills for 2 weeks before the driver.',
    verify: 'Hand-path offset between −0.35 and 0 on most swings.',
    stats: ['miss_right', 'miss_left', 'sg_tee'],
    statNote: 'Two-way miss with the driver in Arccos dispersion (both miss-left and miss-right % high).',
  },
  tempo_quick: {
    name: 'Quick backswing relative to the downswing',
    area: 'Tempo', view: 'any',
    what: 'Your backswing time is short compared with your downswing. Many good players are roughly 3:1 (backswing about three times as long as the downswing), with individual differences. A low ratio means either a rushed backswing or a downswing that slows down.',
    flight: 'Inconsistent contact, arms beating the body in transition, pulls and hooks under pressure.',
    causes: ['Anxiety or trying to hit it hard.', 'Picking the club up with the hands.', 'Starting down before the backswing is finished.'],
    checkpoints: ['Backswing roughly 0.7–1.0 s, downswing roughly 0.25–0.35 s. Film at 60 fps or more for this metric: at 30 fps one frame changes the ratio a lot.'],
    feels: [
      'Count "one-two-three" on the way back and "four" at impact, at the same speed every swing.',
      'Let the club finish going back before you start down.',
    ],
    drills: [
      { name: 'Metronome tempo', how: 'Set a metronome to roughly 200–230 beats per minute. Start back on beat 1, reach the top on beat 4, strike on beat 5 (three beats back, one down). If you cannot follow it, slow the metronome but keep three beats back and one down.', reps: '3 sets × 10 balls' },
      { name: 'Pause at the top', how: 'Full swings with a one-second pause at the top, then a smooth start down.', reps: '15 pause swings, then 15 normal' },
    ],
    progression: 'Metronome on the range for 2 weeks, then the count in your head on the course.',
    verify: 'Tempo ratio between about 2.4 and 3.7 at 60 fps (2.3–3.9 if filmed below 50 fps).',
    stats: ['sg_tee', 'sg_approach'],
    statNote: 'Shows up as a wider driver dispersion. Tempo alone is rarely the main leak; check it against your other faults.',
  },
  tempo_slow: {
    name: 'Very slow backswing',
    area: 'Tempo', view: 'any',
    what: 'Your backswing takes much longer than your downswing. It can cost stored energy and rhythm. First check the filming: a waggle or forward press at the start can make the backswing look longer than it is.',
    flight: 'Loss of distance and a "hit from the top" (casting) move to make up for it.',
    causes: ['Overthinking positions.', 'Swing thoughts that over-control the takeaway.'],
    checkpoints: ['Tempo ratio roughly 3:1; one continuous motion from takeaway to the top.'],
    feels: ['One continuous motion back, like a pendulum; no stopping or checking positions.'],
    drills: [
      { name: 'Continuous swings', how: 'Swing back and through repeatedly without stopping, like a pendulum, three times, then hit a ball with the same rhythm.', reps: '10 rounds of 3 swings + 1 ball' },
      { name: 'Metronome tempo', how: 'Metronome at roughly 200–230 bpm: back on beat 1, top on beat 4, impact on beat 5.', reps: '2 sets × 10 balls' },
    ],
    progression: 'Range for 2 weeks, then use one continuous rehearsal swing before each shot on the course.',
    verify: 'Tempo ratio under about 3.7 at 60 fps (3.9 if filmed below 50 fps).',
    stats: ['sg_tee'],
    statNote: 'Check driving distance in Arccos.',
  },
  tempo_inconsistent: {
    name: 'Inconsistent backswing timing',
    area: 'Tempo', view: 'any',
    what: 'Your backswing takes a different time from swing to swing while your downswing stays similar. Film one club per session: mixing clubs or shot types makes this look worse than it is.',
    flight: 'Inconsistent distance control, especially with irons and wedges.',
    causes: ['No consistent pre-shot routine.', 'Different backswing length on different swings.'],
    checkpoints: ['Backswing time within roughly ±0.12 s across swings with the same club.'],
    feels: ['Same count every swing. Same pre-shot routine every swing.'],
    drills: [
      { name: 'Routine + count', how: 'Build a 15-second routine: behind the ball, one rehearsal, step in, two looks, go. Use the "one-two-three-four" count on every ball.', reps: 'Every ball for one full session' },
      { name: 'Metronome block', how: 'Metronome at one tempo (roughly 200–230 bpm, three beats back, one down) for the whole block.', reps: '40 balls, same club' },
    ],
    progression: 'Groove it on the range for 2 weeks, then use the count on the course.',
    verify: 'Backswing time standard deviation under 0.12 s over at least 5 swings with one club.',
    stats: ['sg_approach'],
    statNote: 'Approach proximity and distance control.',
  },
  setup_upright: {
    name: 'Too upright at address',
    area: 'Setup', view: 'dtl',
    what: 'You do not hinge enough from the hips at address, so the arms have no room and the swing gets flat or steep to compensate.',
    flight: 'Heel strikes, thin shots, inconsistent low point.',
    causes: ['Bending from the waist or knees instead of the hips.', 'Standing too close to the ball.'],
    checkpoints: [
      'Spine roughly 30–40° forward from vertical with a mid-iron (a few degrees less with driver).',
      'Arms hang straight down from the shoulders; hands roughly a fist-and-a-half to a hand-width from the thighs.',
      'Weight over the middle of the feet (laces), not the heels.',
    ],
    feels: ['Push your backside back until your weight is over the balls of your feet, then let the arms hang.'],
    drills: [
      { name: 'Club down the spine', how: 'Hold a club along your back touching head, upper back and tailbone. Hinge from the hips, keeping all three points on the shaft, until the arms hang free.', reps: '5 reps before every session' },
      { name: 'Setup photo check', how: 'Down-the-line photo of your address with a 7-iron and the driver. Compare against the checkpoints.', reps: 'Once a week' },
    ],
    progression: 'Setup check every ball for 2 weeks until it is automatic, then every fifth ball.',
    verify: 'Spine bend at address 28–42° with a mid-iron.',
    stats: ['sg_approach'],
    statNote: 'Strike quality: approach strokes gained.',
  },
  setup_hunched: {
    name: 'Too bent over at address',
    area: 'Setup', view: 'dtl',
    what: 'Very large forward bend at address. It restricts the turn and often leads to standing up during the swing.',
    flight: 'Steep swing, fat shots, toe strikes.',
    causes: ['Ball too far away.', 'Rounded upper back or head hanging down.'],
    checkpoints: ['Spine roughly 30–40° forward from vertical with a mid-iron.', 'Arms hang under the shoulders; the hands are not reaching out toward the ball.'],
    feels: ['Stand a little taller and closer; chest proud, chin off the chest.'],
    drills: [
      { name: 'Club down the spine', how: 'Hold a club along your back touching head, upper back and tailbone. Hinge only until the arms hang free under the shoulders.', reps: '5 reps before every session' },
      { name: 'Setup photo check', how: 'Down-the-line photo of your address. Check that a line down from the shoulders falls roughly over the balls of the feet.', reps: 'Once a week' },
    ],
    progression: 'Setup check every ball for 2 weeks.',
    verify: 'Spine bend at address 28–42° with a mid-iron.',
    stats: ['sg_approach'],
    statNote: 'Strike quality: approach strokes gained.',
  },
  head_dip: {
    name: 'Head dips toward the ground',
    area: 'Posture', view: 'dtl',
    what: 'Your head drops a lot from address to impact. A little lowering is normal in good players; a lot means the body is compensating vertically, often for standing up in the backswing.',
    flight: 'Fat shots, steep angle of attack with the driver.',
    causes: ['Squatting too much in transition.', 'Compensating for standing up in the backswing.'],
    checkpoints: ['Head lowers no more than roughly an inch or two from address to impact.'],
    feels: ['Chest stays the same height; the turn moves you, not a squat.'],
    drills: [
      { name: 'Head-on-the-wall downswings', how: 'Forehead lightly on a folded towel against a wall, slow downswings without pressing harder into the towel or sliding down it.', reps: '2 × 10, daily' },
      { name: 'Low-point line', how: 'Spray or draw a line on the range; put the ball on it. Hit so the divot starts on or just past the line, never behind it.', reps: '3 sets × 10 balls with a 7-iron' },
    ],
    progression: 'Often shrinks on its own once backswing posture is fixed. Re-film after 2 weeks of posture work before working on it directly.',
    verify: 'Head drop under 0.10 torso-lengths.',
    stats: ['sg_approach'],
    statNote: 'Fat shots show as short approach misses in Arccos.',
  },
  head_rise: {
    name: 'Head rises through impact',
    area: 'Posture', view: 'dtl',
    what: 'Your head moves up by impact. It is almost always a symptom of early extension or standing up in the backswing, not a "looking up" problem.',
    flight: 'Thin and topped shots.',
    causes: ['Standing up to make room for the arms (early extension).', 'Standing up in the backswing.'],
    checkpoints: ['Head height at impact about the same as at address; chest still covering the ball.'],
    feels: ['Chest stays down over the ball until the hands are past your lead thigh.'],
    drills: [
      { name: 'Chair / wall tush drill', how: 'Backside lightly on a chair back; keep contact through impact while you turn. If the backside stays back, the head does not need to rise.', reps: '3 × 10 slow swings, then 10 half-swing balls' },
      { name: 'Low-point line', how: 'Ball on a line; strike the ground just past the line. Thin shots mean you rose.', reps: '3 sets × 10 balls' },
    ],
    progression: 'Fix together with early extension; re-film after 2 weeks.',
    verify: 'Head rise under 0.08 torso-lengths.',
    stats: ['sg_approach'],
    statNote: 'Thin strikes go long and low: long approach misses.',
  },
  head_toward_ball: {
    name: 'Head moves toward the ball',
    area: 'Posture', view: 'dtl',
    what: 'Your head moves toward the ball by impact, usually with the pelvis moving in too.',
    flight: 'Heel strikes and shanks.',
    causes: ['Weight on the toes at address.', 'Early extension.'],
    checkpoints: ['Weight over the middle of the feet at address and at impact.'],
    feels: ['Pressure toward the heels through impact.'],
    drills: [
      { name: 'Toes-up drill', how: 'Put a thin board or a club under the balls of your feet so the toes are slightly raised. Hit half shots without losing balance toward the ball.', reps: '20 balls' },
      { name: 'Heel-strike gate', how: 'Put a second ball (or a headcover) an inch inside the heel of the club at address. Hit without touching it.', reps: '3 sets × 10 balls' },
    ],
    progression: 'Fix with early extension; half swings first.',
    verify: 'Head move toward the ball under 0.1 torso-lengths.',
    stats: ['sg_approach'],
    statNote: 'Heel and shank misses on approach.',
  },
  trail_knee_straightens: {
    name: 'Trail knee straightens in the backswing',
    area: 'Pivot', view: 'dtl',
    what: 'Your trail leg straightens a lot by the top. Some straightening is normal and helps the hips turn; it is a problem when it lets the pelvis stand up and you lose posture.',
    flight: 'Thin shots, loss of posture and power. Only treat it as a priority if your posture also changes by the top.',
    causes: ['Turning the hips by lifting rather than rotating.', 'Limited hip mobility.'],
    checkpoints: ['Trail knee keeps some flex at the top; it does not need to be rigid.', 'Trail hip goes back, not up.'],
    feels: ['Trail knee stays flexed and pointing slightly at the ball; pressure on the inside of the trail foot.'],
    drills: [
      { name: 'Ball under trail foot', how: 'Place a golf ball under the outside of your trail foot. Make backswings feeling pressure on the inside of the foot.', reps: '20 rehearsals, then 20 balls' },
      { name: 'Club across the chest turns', how: 'Club across your chest in posture, turn to the top keeping the trail knee flex and your backside on an imaginary wall.', reps: '3 × 10 daily' },
    ],
    progression: 'Combine with posture drills; re-film after 2 weeks.',
    verify: 'Trail knee straightens less than about 15°. If it straightens more, spine bend at the top holds within 2° of address (the app then rates it only half as severe).',
    stats: ['sg_approach'],
    statNote: 'Strike quality.',
  },
  hip_sway: {
    name: 'Hip sway away from the target',
    area: 'Pivot', view: 'fo',
    what: 'Your hips slide away from the target in the backswing instead of turning. You then have to slide back to hit the ball.',
    flight: 'Fat shots, inconsistent low point, loss of power.',
    causes: ['Trying to "load" by shifting rather than turning.', 'Weak trail-side glute or limited trail-hip rotation.'],
    checkpoints: ['Face-on: the trail hip stays roughly over or inside the trail foot at the top; it does not move outside it.'],
    feels: ['Turn your trail hip pocket behind you, like closing a car door with your backside.'],
    drills: [
      { name: 'Stick outside the trail hip', how: 'Alignment stick in the ground just outside your trail hip at address. Turn back without touching it.', reps: '3 × 10 balls' },
      { name: 'Trail-foot flare', how: 'Flare your trail foot out about 20° to make turning easier. Hit with it flared and keep it if contact improves.', reps: '20 balls, compare contact with 10 balls square' },
      { name: 'Trail-glute activation', how: 'Single-leg glute bridges or side-lying clams on the trail side.', reps: '2 × 12 each side, daily (at home)' },
    ],
    progression: 'Slow turns with the stick for 1 week, then half swings, then full swings.',
    verify: 'Hip sway at the top under 0.15 torso-lengths.',
    stats: ['sg_approach'],
    statNote: 'Fat and thin shots: approach strokes gained.',
  },
  head_sway: {
    name: 'Head sways away from the target',
    area: 'Pivot', view: 'fo',
    what: 'Your head moves a long way away from the target in the backswing. A little is fine and normal, especially with the driver; a lot makes the low point hard to repeat.',
    flight: 'Fat and thin shots.',
    causes: ['Swaying instead of turning.', 'Hip sway carrying the upper body with it.'],
    checkpoints: ['Head moves no more than roughly its own width away from the target by the top.'],
    feels: ['Turn around your spine like a barber pole.'],
    drills: [
      { name: 'Shadow drill', how: 'Face-on with the sun behind you, watch your head shadow stay inside a marked circle during the backswing.', reps: '20 rehearsals, then 10 balls' },
      { name: 'Stick outside the trail hip', how: 'Alignment stick just outside the trail hip. Turn back without touching it; the head usually follows the hips.', reps: '2 sets × 10 balls' },
    ],
    progression: 'Rehearsals first, then half swings, then full.',
    verify: 'Head sway under 0.20 torso-lengths.',
    stats: ['sg_approach'],
    statNote: 'Strike quality.',
  },
  reverse_pivot: {
    name: 'Reverse pivot',
    area: 'Pivot', view: 'fo',
    what: 'Your head and upper body move toward the target in the backswing, then away from it in the downswing: weight goes the wrong way.',
    flight: 'Weak slices, tops, fat shots, big loss of distance. Often feeds an over-the-top move.',
    causes: ['Trying to keep the head still too rigidly.', 'Lifting the arms without turning.', 'Tilting the lead shoulder toward the target instead of turning it down.'],
    checkpoints: ['At the top the spine tilts slightly away from the target and the sternum is over or behind the trail thigh.'],
    feels: ['Load into the trail heel; let the head move slightly back with the turn.', 'Trail shoulder turns behind you and higher; lead shoulder works down.'],
    drills: [
      { name: 'Club-across-shoulders tilt check', how: 'Club across your shoulders in posture. Turn back: at the top the club should point outside the ball and your chest should be over your trail thigh. Check face-on in a mirror.', reps: '3 × 10 rehearsals' },
      { name: 'Trail-foot step-back', how: 'Start with feet together, step the trail foot back as you take the club away, then hit. This puts pressure into the trail side at the top.', reps: '20 balls' },
    ],
    progression: 'Rehearsals → half swings → full swings over 2 weeks.',
    verify: 'Head moves less than 0.10 torso-lengths toward the target in the backswing, and spine tilt at the top is no more than 2° toward the target (ideally tilted away).',
    stats: ['sg_tee', 'miss_right'],
    statNote: 'Short, weak drives and a slice-side miss.',
  },
  hanging_back: {
    name: 'Hanging back (no shift to the lead side)',
    area: 'Pivot', view: 'fo',
    what: 'At impact your hips have not moved toward the target. Good players have most of their pressure on the lead side by impact.',
    flight: 'Fat and thin shots, flips, high weak shots, inconsistent low point.',
    causes: ['Trying to lift the ball into the air.', 'Upper body starts the downswing.', 'Swaying away in the backswing, so the shift back never finishes.'],
    checkpoints: ['At impact the lead hip is over or slightly outside the lead foot; hands ahead of the ball with irons.'],
    feels: ['Start down by shifting pressure into the lead foot, then turn.'],
    drills: [
      { name: 'Step-through drill', how: 'After impact, walk your trail foot through toward the target.', reps: '20 balls' },
      { name: 'Towel behind the ball', how: 'Towel about 4 inches behind the ball. Hit without touching it: it forces the low point forward.', reps: '3 sets × 10 balls with a 7-iron' },
      { name: 'Lead-foot pressure pump', how: 'From the top, pump the lead knee toward the target twice feeling pressure in the lead heel, then swing through.', reps: '15 balls' },
    ],
    progression: 'Irons for 2 weeks, then the driver (where a little hang-back at impact is normal).',
    verify: 'Hip shift at impact 0.05–0.3 torso-lengths toward the target.',
    stats: ['sg_approach'],
    statNote: 'Fat approach shots: short misses and poor proximity.',
  },
  hip_slide: {
    name: 'Excessive hip slide',
    area: 'Pivot', view: 'fo',
    what: 'Your hips slide far toward the target instead of turning, which gets the club stuck behind you.',
    flight: 'Blocks and hooks.',
    causes: ['Overdone "bump" feels.', 'Limited lead-hip internal rotation: the hips slide because they cannot turn.'],
    checkpoints: ['Lead hip just outside the lead foot at impact, not well past it; lead leg straightening through impact.'],
    feels: ['Bump then turn: after the first shift, the lead hip goes back and around.'],
    drills: [
      { name: 'Stick outside lead hip', how: 'Alignment stick just outside the lead hip at address. Turn through without bumping it hard.', reps: '3 sets × 10 balls' },
      { name: 'Lead-leg post', how: 'Half swings feeling the lead leg straighten and the lead hip pocket move back behind you through impact.', reps: '20 balls' },
    ],
    progression: 'Half swings for 1 week, then full.',
    verify: 'Hip shift at impact under 0.35 torso-lengths.',
    stats: ['miss_right', 'miss_left'],
    statNote: 'Two-way miss with the driver.',
  },
  finish_on_back_foot: {
    name: 'Finishing on the back foot',
    area: 'Pivot', view: 'fo',
    what: 'At the finish your hips have not reached the lead side. It is usually the result of hanging back or swinging harder than you can balance.',
    flight: 'Loss of power and inconsistent strike.',
    causes: ['Hanging back.', 'Off-balance swing that is too hard.'],
    checkpoints: ['Finish fully on the lead foot, trail toe only touching, belt buckle facing the target or left of it.'],
    feels: ['Hold a balanced finish for 3 seconds on every shot.'],
    drills: [
      { name: 'Hold the finish', how: 'Every ball, hold your finish 3 seconds. If you can\'t, you swung too hard: drop to 80% until you can.', reps: 'Every ball for one whole session' },
      { name: 'Step-through drill', how: 'After impact, walk your trail foot through toward the target.', reps: '20 balls' },
    ],
    progression: 'Make the 3-second hold part of your routine on the range for 2 weeks.',
    verify: 'Hips at least 65% of the way to the lead foot at the finish.',
    stats: ['sg_tee'],
    statNote: 'Driving distance.',
  },
  lead_arm_collapse: {
    name: 'Lead arm collapses at the top',
    area: 'Arms', view: 'fo',
    what: 'Your lead arm bends a lot at the top. A little bend is normal; a lot shrinks the arc and makes the swing length vary.',
    flight: 'Loss of distance, inconsistent strike.',
    causes: ['Swinging the arms past the end of your turn.', 'Limited shoulder turn.'],
    checkpoints: ['Lead arm fairly straight but not rigid at the top, roughly 160–180°.'],
    feels: ['Wide, not long: hands push away from your chest; the swing ends when your turn ends.'],
    drills: [
      { name: 'Three-quarter "width" swings', how: 'Stop the backswing when the lead arm wants to bend; that is your full swing for now.', reps: '3 sets × 10 balls' },
      { name: 'Lead-arm-only swings', how: 'Lead arm only, half swings with a wedge, keeping the arm extended.', reps: '2 × 10 swings, then 10 balls' },
    ],
    progression: 'Add turn (mobility) to get length back. Re-film after 3 weeks.',
    verify: 'Lead arm angle at the top over 145°.',
    stats: ['sg_tee'],
    statNote: 'Driving distance.',
  },
  reverse_tilt_impact: {
    name: 'Upper body ahead of the ball at impact',
    area: 'Pivot', view: 'fo',
    what: 'At impact your upper body leans toward the target. Good players have the sternum behind the ball with the spine tilted away from the target.',
    flight: 'Steep strikes, pulls, low drives with lots of spin.',
    causes: ['Lunging with the upper body from the top.', 'Ball too far back in the stance.', 'Reverse pivot in the backswing.'],
    checkpoints: ['At impact the spine tilts away from the target roughly 10–25° (more with the driver), head behind the ball.'],
    feels: ['Hips go toward the target, head stays back.'],
    drills: [
      { name: 'Tee-forward driver drill', how: 'With the driver, put a second tee about 4 inches in front of the ball. Hit up through both: you must stay behind the ball to do it.', reps: '20 balls' },
      { name: 'Trail-shoulder-down rehearsal', how: 'Pause at the top, feel the trail shoulder move down (not out) as the hips shift, rehearse to impact slowly, then hit.', reps: '15 balls with a 7-iron' },
    ],
    progression: 'Driver first, then irons.',
    verify: 'Spine tilt at impact away from the target (positive).',
    stats: ['sg_tee'],
    statNote: 'Driving distance and launch.',
  },
  limited_turn: {
    name: 'Limited shoulder turn (estimate)',
    area: 'Pivot', view: 'any',
    what: 'Your estimated shoulder turn at the top is below a full turn. This is a rough estimate from a single camera, so treat it as a hint and check it with a face-on video.',
    flight: 'Loss of distance; arms take over.',
    causes: ['Thoracic spine mobility.', 'Restricting the hip turn too much.'],
    checkpoints: ['Back roughly facing the target at the top: roughly 85–90° shoulder turn.'],
    feels: ['Let your lead heel come up slightly if needed; turn your back to the target.'],
    drills: [
      { name: 'Open-book T-spine stretch', how: 'Lie on your side, knees bent at 90°, rotate the top arm open and follow it with your eyes.', reps: '2 × 10 each side, daily (at home)' },
      { name: 'Lead-heel-lift turns', how: 'Make backswings letting the lead heel lift an inch, back to the target, then plant it to start down.', reps: '2 sets × 10 balls' },
    ],
    progression: 'Mobility daily for 3 weeks while swinging normally; re-film.',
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
  { id: 'sg_short', label: 'Strokes gained: short game', step: 0.1, sg: true },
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

// Root-cause chains: upstream fault → faults it commonly causes. Earlier links in the swing (setup, backswing)
// come first, so fixing the upstream fault often shrinks or removes the downstream ones.
export const FAULT_CHAINS = {
  setup_upright: ['posture_loss_backswing', 'early_extension', 'head_toward_ball'],
  setup_hunched: ['posture_loss_backswing', 'early_extension', 'head_rise'],
  trail_knee_straightens: ['posture_loss_backswing'],
  posture_loss_backswing: ['early_extension', 'head_rise', 'head_dip', 'stuck_inside'],
  early_extension: ['stuck_inside', 'head_rise', 'head_toward_ball'],
  hip_sway: ['head_sway', 'hanging_back', 'finish_on_back_foot'],
  reverse_pivot: ['over_the_top', 'hanging_back', 'reverse_tilt_impact', 'finish_on_back_foot'],
  hanging_back: ['finish_on_back_foot'],
  hip_slide: ['stuck_inside'],
  limited_turn: ['lead_arm_collapse'],
};

// Turn the latest swing faults + course stats into a ranked list of priorities.
// Adds `causedBy` (id of a likely upstream fault that is also present) and `rootOf` (ids it likely causes).
export function priorities(faults, stats = {}, handed = 'right') {
  const sliceSide = handed === 'left' ? 'miss_left' : 'miss_right', hookSide = handed === 'left' ? 'miss_right' : 'miss_left';
  const sideWord = k => (k === 'miss_right' ? 'right' : 'left');
  const out = faults.map(f => {
    const lib = FAULTS[f.id] || {};
    let score = f.severity * 10;
    const why = [];
    // course link: use the worst related strokes-gained category, capped, so faults with many tags don't win by count
    const sgs = (lib.stats || []).filter(s => SG_NAMES[s] && Number.isFinite(stats[s]) && stats[s] < 0).sort((a, b) => stats[a] - stats[b]);
    if (sgs.length) {
      score += Math.min(4, -stats[sgs[0]] * 2) + Math.min(1, (sgs.length - 1) * 0.5);
      why.push(...sgs.map(s => `${SG_NAMES[s]} strokes gained is ${stats[s]}`));
    }
    // directional misses: right-hander's slice = right; mirror for lefties
    const slice = stats[sliceSide], hook = stats[hookSide];
    const twoWay = slice > 20 && hook > 20;
    if (['over_the_top', 'reverse_pivot'].includes(f.id) && slice > 25 && !(hook > slice)) { score += 3; why.push(`${slice}% of drives miss ${sideWord(sliceSide)}, the classic over-the-top / slice miss`); }
    if (['early_extension', 'stuck_inside', 'hip_slide', 'posture_loss_backswing'].includes(f.id) && twoWay) { score += 2; why.push('Arccos shows a two-way miss with the driver'); }
    else if (['stuck_inside', 'hip_slide'].includes(f.id) && hook > 25) { score += 1.5; why.push(`${hook}% of drives miss ${sideWord(hookSide)}, typical when the club gets stuck and the hands flip`); }
    return { ...f, score: +score.toFixed(1), why, rootOf: [], causedBy: null };
  });

  // Root-cause pass: fix the earliest link first. An upstream fault that is clearly present (severity ≥ 0.25)
  // inherits part of its downstream faults' score and is ranked above them.
  const byId = Object.fromEntries(out.map(p => [p.id, p]));
  const upstreamOf = id => Object.keys(FAULT_CHAINS).filter(u => FAULT_CHAINS[u].includes(id) && byId[u] && byId[u].severity >= 0.25);
  for (const p of out) {
    const ups = upstreamOf(p.id);
    if (!ups.length) continue;
    const up = ups.map(u => byId[u]).sort((a, b) => b.severity - a.severity)[0];
    p.causedBy = up.id;
    up.rootOf.push(p.id);
  }
  // propagate bonuses from the bottom of the chain up (a few passes covers chains of length ≤ 4)
  const base = Object.fromEntries(out.map(p => [p.id, p.score]));
  const total = id => base[id] + byId[id].rootOf.reduce((s, d) => s + Math.min(3, total(d) * 0.3), 0);
  for (const p of out) {
    const t = total(p.id);
    if (t > p.score) {
      p.score = +t.toFixed(1);
      p.why.push(`Likely root cause of ${p.rootOf.map(d => (FAULTS[d] ? FAULTS[d].name.toLowerCase() : d)).join(', ')}: fix this first`);
    }
  }
  // a downstream fault never outranks its root
  for (let pass = 0; pass < 4; pass++) {
    for (const p of out) {
      if (!p.causedBy) continue;
      const up = byId[p.causedBy];
      if (p.score >= up.score) p.score = +Math.max(0, up.score - 0.1).toFixed(1);
    }
  }
  for (const p of out) if (p.causedBy) p.why.push(`Probably a result of ${(FAULTS[p.causedBy] ? FAULTS[p.causedBy].name.toLowerCase() : p.causedBy)}; it may fade once that is fixed`);
  return out.sort((a, b) => b.score - a.score);
}

// How many strokes per round each part of the game is losing (positive = losing), from whatever is entered.
function sgLosses(stats) {
  const v = k => (Number.isFinite(stats[k]) ? Math.max(0, -stats[k]) : 0);
  return { tee: v('sg_tee'), approach: v('sg_approach'), short: v('sg_short'), putting: v('sg_putting'),
    known: Object.keys(SG_NAMES).some(k => Number.isFinite(stats[k])) };
}

// Where are strokes being lost? Plain-language advice from strokes gained.
export function courseInsights(stats = {}) {
  const sg = Object.keys(SG_NAMES).filter(k => Number.isFinite(stats[k])).map(k => ({ k, v: stats[k], name: SG_NAMES[k] }));
  const notes = [];
  const sgn = v => `${v > 0 ? '+' : ''}${v}`;
  if (sg.length) {
    sg.sort((a, b) => a.v - b.v);
    const worst = sg[0];
    if (worst.v < 0) {
      notes.push(`Biggest leak: ${worst.name} (${sgn(worst.v)} strokes per round against your Arccos benchmark). Set the Arccos benchmark to scratch to see the gap to your goal.`);
      const L = sgLosses(stats);
      const greens = L.short + L.putting, swing = L.tee + L.approach;
      if ((worst.k === 'sg_putting' || worst.k === 'sg_short') || (greens > swing && greens > 0.5)) {
        const share = Math.round(Math.min(60, Math.max(40, 100 * greens / ((greens + swing) || 1))) / 5) * 5;
        notes.push(`Your swing is not your biggest lever right now: chipping and putting cost ${greens.toFixed(1)} strokes a round against ${swing.toFixed(1)} from driving and approach. Put about ${share}% of practice time into the short game and putting; the practice plan does this for you.`);
      } else if (worst.k === 'sg_approach') {
        notes.push('Approach is usually where scratch players separate. Beyond swing faults, learn your carry distance with every wedge and iron (Arccos smart distances) and aim at the middle of the green unless you have a wedge in hand.');
      } else if (worst.k === 'sg_tee') {
        notes.push('Driving: most strokes lost off the tee come from penalties and recovery shots, not from missing the fairway by a few yards. Pick one reliable shape and aim so the miss stays in play.');
      }
    }
    const best = sg[sg.length - 1];
    if (best.v > 0) notes.push(`Strength: ${best.name} (${sgn(best.v)}). Keep it sharp with short maintenance practice; don't spend your main time here.`);
  }
  const L = stats.miss_left, R = stats.miss_right;
  if (Number.isFinite(L) && Number.isFinite(R)) {
    if (L > 20 && R > 20) notes.push(`Driver misses go both ways (${L}% left, ${R}% right). A two-way miss usually points to strike and face control (posture through impact) rather than aim. Until it is fixed, favour one shape and a club you can keep in play on tight holes.`);
    else if (Math.max(L, R) > 25 && Math.max(L, R) >= 2 * Math.min(L, R)) notes.push(`Most driver misses go ${L > R ? 'left' : 'right'} (${Math.max(L, R)}%). On the course, aim so that miss stays in play (tee up on the ${L > R ? 'left' : 'right'} side of the box and aim away from the trouble on that side).`);
  }
  if (Number.isFinite(stats.fairways) && stats.fairways < 45) notes.push(`Fairways hit is ${stats.fairways}%. Distance usually still pays, so keep the driver on open holes; use a 3-wood or hybrid only where trouble pinches the landing area.`);
  if (Number.isFinite(stats.putts) && stats.putts > 33) notes.push(`${stats.putts} putts per round${Number.isFinite(stats.sg_putting) ? '' : ' (putts per round also depends on how many greens you hit; strokes gained putting is the fairer measure)'}: lag putting to avoid 3-putts is usually the quickest win.`);
  if (Number.isFinite(stats.up_down) && stats.up_down < 35) notes.push(`Up-and-down ${stats.up_down}%: scratch players get up and down roughly half the time. Build one reliable chip (a bump-and-run with an 8- or 9-iron) and use it whenever you have green to work with.`);
  return notes;
}

// Practice blocks for the short game and putting. Rotated by day so the week covers each skill.
const PUTT_BLOCKS = [
  'Putting: lag ladder: 3 balls each from 20, 30 and 40 ft, all must finish inside a 3-ft circle; then 3-ft circle drill (6 balls round the hole, make 18 in a row)',
  'Putting: start-line gate: two tees just wider than the ball 1 ft in front, 20 putts from 6 ft through the gate; then 10 putts from 30+ ft, scoring 3-putts',
  'Putting: pressure game: 5 balls each from 3, 4, 5 and 6 ft; restart the distance if you miss. Finish with 10 lag putts up and down a slope',
];
const SHORT_BLOCKS = [
  'Chipping: one-club bump-and-run with an 8- or 9-iron: 10 balls each to 3 pins at different distances, landing spot marked with a towel',
  'Chipping: up-and-down game: 9 balls from different lies (fairway, rough, uphill, downhill), chip and putt out each, record how many you save',
  'Chipping + pitching: 10 pitches each at 20, 30 and 40 yd with a wedge, finishing inside a 10-ft circle; note which distance is weakest',
];
const STAGES = [
  'slow motion and half swings, no ball first',
  'half to three-quarter swings at about 70% speed',
  'full swings at 80–90%, last 10 at full speed',
];

// Weekly practice plan from the top priorities and course stats.
export function practicePlan(prios, stats = {}, sessions = 3) {
  const primary = prios[0] && FAULTS[prios[0].id] ? { p: prios[0], lib: FAULTS[prios[0].id] } : null;
  // secondary: the next priority that isn't just a symptom of the primary (that one should fade on its own)
  const secP = prios.slice(1).find(p => FAULTS[p.id] && !(primary && (p.causedBy === primary.p.id || (FAULT_CHAINS[primary.p.id] || []).includes(p.id))));
  const secondary = secP ? { p: secP, lib: FAULTS[secP.id] } : null;

  // time split from strokes gained: weight the plan toward where strokes are lost
  const L = sgLosses(stats);
  const greens = L.short + L.putting, swing = L.tee + L.approach;
  // no strokes-gained data (or nothing negative): keep about 20% short-game maintenance; otherwise 20–60% by loss share
  let shortShare = greens + swing > 0 ? Math.min(0.6, Math.max(0.2, greens / (greens + swing))) : 0.2;
  if (!primary) shortShare = Math.max(shortShare, 0.5);
  const SESSION = 60;
  const r5 = m => Math.max(5, Math.round(m / 5) * 5);
  const greensMins = r5(SESSION * shortShare);
  const puttMins = greens ? r5(greensMins * (L.putting / greens)) : r5(greensMins / 2);
  const chipMins = Math.max(0, greensMins - puttMins);
  const doPutt = puttMins > 0 && (!greens || L.putting > 0);
  const doChip = chipMins > 0 && (!greens || L.short > 0);

  // drills: range drills rotate through the week; "daily" mobility/home drills go in their own block
  const isHome = d => /daily/i.test(d.reps);
  const plan = [];
  for (let d = 0; d < sessions; d++) {
    const blocks = [];
    const stage = STAGES[Math.min(d, STAGES.length - 1)];
    if (primary) {
      const range = primary.lib.drills.filter(x => !isHome(x));
      const list = range.length ? range : primary.lib.drills;
      const a = list[d % list.length], b = list.length > 1 ? list[(d + 1) % list.length] : null;
      blocks.push({ mins: 10, text: `Warm-up (wedge to 7-iron, 15 balls), then ${a.name} (${stage}): ${a.reps}`, title: a.name, how: a.how, check: primary.lib.verify });
      if (b) blocks.push({ mins: shortShare >= 0.5 ? 10 : 15, text: `${b.name} (${stage}): ${b.reps}`, title: b.name, how: b.how, check: primary.lib.verify });
    } else {
      blocks.push({ mins: 10, text: 'Warm-up: 15 balls wedge to 7-iron, full routine on every fifth ball' });
    }
    if (secondary && shortShare < 0.5) {
      const list = secondary.lib.drills.filter(x => !isHome(x));
      const dr = (list.length ? list : secondary.lib.drills)[d % (list.length || secondary.lib.drills.length)];
      blocks.push({ mins: 10, text: `Secondary, ${secondary.lib.name}: ${dr.name}: ${dr.reps}`, title: dr.name, how: dr.how, check: secondary.lib.verify });
    }
    if (doPutt && doChip && greensMins < 20) {
      // too little time to do both well: alternate putting and chipping days, one proper block each
      const putt = L.putting >= L.short ? d % 2 === 0 : d % 2 === 1;
      blocks.push({ mins: Math.max(10, greensMins), text: putt ? PUTT_BLOCKS[d % PUTT_BLOCKS.length] : SHORT_BLOCKS[d % SHORT_BLOCKS.length] });
    } else {
      if (doPutt) blocks.push({ mins: Math.max(10, puttMins), text: PUTT_BLOCKS[d % PUTT_BLOCKS.length] });
      if (doChip) blocks.push({ mins: Math.max(10, chipMins), text: SHORT_BLOCKS[d % SHORT_BLOCKS.length] });
    }
    blocks.push({ mins: 10, text: 'Transfer: 10 balls with full routine, changing club and target every ball (play the course in your head). Score each: good, playable, or lost' });
    if (d === 0 && primary) {
      const home = [primary, secondary].filter(Boolean).flatMap(x => x.lib.drills.filter(isHome));
      if (home.length) blocks.push({ mins: 10, text: `At home, every day this week: ${home.map(h => `${h.name}: ${h.reps}`).join('; ')}` });
    }
    if (d === sessions - 1) blocks.push({ mins: 5, text: 'Film 5 swings with one club, from the same camera spot and angle as last time, and re-run the analysis' });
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

// Human labels for metrics. `good` is the target range shown in the app; keep it in line with diagnose() in analysis.js.
export const METRIC_INFO = {
  tempo: { label: 'Tempo (back:down)', unit: ':1', good: [2.4, 3.7] },
  backswing_s: { label: 'Backswing time', unit: ' s' },
  downswing_s: { label: 'Downswing time', unit: ' s' },
  spine_address: { label: 'Spine bend at address', unit: '°', good: [28, 42] },
  spine_top: { label: 'Spine bend at top', unit: '°' },
  spine_impact: { label: 'Spine bend at impact', unit: '°' },
  spine_loss_top: { label: 'Posture lost by top', unit: '°', good: [-5, 3] },
  spine_loss_impact: { label: 'Posture lost by impact', unit: '°', good: [-4, 6] },
  pelvis_to_ball: { label: 'Pelvis toward ball', unit: ' TL', good: [-0.2, 0.08] },
  head_down_impact: { label: 'Head drop at impact', unit: ' TL', good: [-0.08, 0.1] },
  head_to_ball_impact: { label: 'Head toward ball', unit: ' TL', good: [-0.1, 0.1] },
  path_offset: { label: 'Downswing hand path', unit: ' TL', good: [-0.35, 0.05] },
  trail_knee_straighten: { label: 'Trail knee straightening', unit: '°', good: [-10, 15] },
  hip_sway_top: { label: 'Hip sway (backswing)', unit: ' TL', good: [-0.1, 0.15] },
  head_sway_top: { label: 'Head sway (backswing)', unit: ' TL', good: [-0.1, 0.2] },
  hip_slide_impact: { label: 'Hip shift at impact', unit: ' TL', good: [0.05, 0.35] },
  head_ahead_impact: { label: 'Head toward target at impact', unit: ' TL' },
  spine_tilt_top: { label: 'Spine tilt away at top', unit: '°', good: [-2, 20] },
  spine_tilt_impact: { label: 'Spine tilt away at impact', unit: '°', good: [8, 32] },
  lead_arm_top: { label: 'Lead arm at top', unit: '°', good: [145, 185] },
  finish_weight_lead: { label: 'Finish on lead side', unit: '', pct: true, good: [0.65, 1.3] },
  hand_height_top: { label: 'Hand height at top', unit: ' TL' },
  shoulder_turn_est: { label: 'Shoulder turn (est.)', unit: '°', good: [80, 110] },
  hip_turn_est: { label: 'Hip turn (est.)', unit: '°' },
  x_factor_est: { label: 'X-factor (est.)', unit: '°' },
};

// Plain-language titles for the report's "Do this now" card (the technical name stays as a subtitle).
export const PLAIN = {
  early_extension: 'You stand up through impact', posture_loss_backswing: 'You stand up in the backswing',
  over_the_top: 'Your hands come over the top', stuck_inside: 'The club gets stuck behind you',
  tempo_quick: 'Your backswing is rushed', tempo_slow: 'Your backswing is slow for your downswing',
  tempo_inconsistent: 'Your timing changes from swing to swing', setup_upright: 'You stand too tall at address',
  setup_hunched: 'You bend over too much at address', head_dip: 'Your head drops into impact',
  head_rise: 'Your head lifts before impact', head_toward_ball: 'Your head moves toward the ball',
  trail_knee_straightens: 'Your trail knee straightens going back', hip_sway: 'Your hips slide away going back',
  head_sway: 'Your head drifts away going back', reverse_pivot: 'Your weight goes the wrong way',
  hanging_back: 'You stay on your back foot', hip_slide: 'Your hips slide instead of turning',
  finish_on_back_foot: 'You finish on your back foot', lead_arm_collapse: 'Your lead arm folds at the top',
  reverse_tilt_impact: 'You lean toward the target at impact', limited_turn: 'Your shoulder turn is short',
};
// The one measure that shows each fault (for the gauge on the report and the trend on Progress).
export const KEY_METRIC = {
  early_extension: 'spine_loss_impact', posture_loss_backswing: 'spine_loss_top', over_the_top: 'path_offset', stuck_inside: 'path_offset',
  tempo_quick: 'tempo', tempo_slow: 'tempo', setup_upright: 'spine_address', setup_hunched: 'spine_address',
  head_dip: 'head_down_impact', head_rise: 'head_down_impact', head_toward_ball: 'head_to_ball_impact', trail_knee_straightens: 'trail_knee_straighten',
  hip_sway: 'hip_sway_top', head_sway: 'head_sway_top', reverse_pivot: 'spine_tilt_top', hanging_back: 'hip_slide_impact', hip_slide: 'hip_slide_impact',
  finish_on_back_foot: 'finish_weight_lead', lead_arm_collapse: 'lead_arm_top', reverse_tilt_impact: 'spine_tilt_impact', limited_turn: 'shoulder_turn_est',
};
// A measure in words people use: degrees stay degrees; torso lengths become an estimated distance (a torso is about 50 cm).
export function plainValue(k, v) {
  const info = METRIC_INFO[k] || {};
  if (!Number.isFinite(v)) return '–';
  if (info.pct) return Math.round(v * 100) + '%';
  if (info.unit === ' TL') return `about ${Math.round(Math.abs(v) * 50)} cm`;
  if (info.unit === ':1') return v.toFixed(1) + ':1';
  return Math.round(v) + (info.unit || '');
}
