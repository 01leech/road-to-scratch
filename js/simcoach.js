// Ball data from the simulator + what the video measured on the body, read together for one swing session.
// The ball numbers say WHAT happened at impact (path, face, attack, strike); the body faults say WHY. Each finding
// names the fault it points to (so the fix in coach.js applies) and says how to check it on the next RangeX shot.
// Pure: no DOM. Right = positive; flip for a left-hander.
import { clubKind, TARGETS } from './practice.js';

const fin = Number.isFinite;
const r1 = v => (Math.round(v * 10) / 10).toFixed(1);
const lr = (v, flip) => `${r1(Math.abs(v))}° ${v * flip < 0 ? 'out-to-in' : 'in-to-out'}`;

// Lowest club speed (mph) of a full swing, by club type, when the golfer's own usual speed isn't known yet.
export const FULL_SPEED = { driver: 80, wood: 72, iron: 62, wedge: 52, other: 50 };

// Full swing or a partial one (chip, pitch, half swing)? Only the video decides: hands at or above shoulder height
// at the top is a full swing. A short carry or a low club speed alone doesn't make a swing partial (a heavy strike
// or a misread does that too), so without the top of the backswing on video the swing is taken as full.
// Returns { size: 'full' | 'part', by: 'video' | 'assumed', handTop }
export function swingSize({ handTop } = {}) {
  if (fin(handTop)) return { size: handTop >= -0.25 ? 'full' : 'part', by: 'video', handTop };
  return { size: 'full', by: 'assumed' };
}

// shot: one simulator shot (yards, mph, right = positive). faults: [{ id }] found in the video(s) of that swing.
// views: which camera angles were analysed ('dtl', 'fo'). handTop: hand height at the top (torso lengths above the
// shoulders) from the video; usualSpeed: the golfer's usual club speed with this club.
// Returns [{ id, title, text, fault, check, tone }].
export function simInsights({ shot, faults = [], views = [], club = '', handed = 'right', handTop, usualSpeed }) {
  if (!shot) return [];
  const out = [], flip = handed === 'left' ? -1 : 1, kind = clubKind(club || shot.club), T = TARGETS[kind] || {};
  const has = id => faults.some(f => f.id === id);
  const sawDTL = views.includes('dtl'), sawFO = views.includes('fo');
  const p = fin(shot.path) ? shot.path * flip : NaN, ftp = fin(shot.faceToPath) ? shot.faceToPath * flip : fin(shot.face) && fin(shot.path) ? (shot.face - shot.path) * flip : NaN;
  const size = swingSize({ handTop });
  const short = size.size === 'part';
  const add = (o) => out.push({ tone: 'work', ...o });
  // A full swing that the ball numbers don't fit: a very heavy strike, or the simulator misread the shot.
  const ref = fin(usualSpeed) ? usualSpeed : FULL_SPEED[kind] || 50;
  const offShot = !short && fin(shot.clubSpeed) && shot.clubSpeed < ref * 0.6;
  if (offShot) {
    out.push({ id: 'misread', tone: 'work', title: 'Full swing, but the ball numbers don\'t fit it',
      text: `${size.by === 'video' ? 'The video shows a full swing (hands above your shoulders at the top)' : 'Taken as a full swing'}, but RangeX recorded ${r1(shot.clubSpeed)} mph of club speed${fin(shot.carry) ? ` and ${Math.round(shot.carry)} yd of carry` : ''}${fin(shot.smash) ? `, smash ${shot.smash}` : ''}. A full swing with this club ${fin(usualSpeed) ? `is usually about ${Math.round(usualSpeed)} mph for you` : `is normally ${ref}+ mph`}. Either the club hit the mat well before the ball (very heavy) or RangeX misread the shot. ${fin(shot.smash) && shot.smash < 1.1 ? 'The low smash points to a heavy strike.' : ''} Take this shot's numbers with caution.`,
      check: 'Look at the replay at impact: a divot or mat slap before the ball means heavy; a clean strike means the reading was off, and you can delete the shot in Practice.' });
  }
  // A chip or pitch: an open face and a leftward path are often how it's played, so only full swings get judged on them.
  if (short) {
    const how = 'The video shows a short backswing (hands below your shoulders at the top)';
    out.push({ id: 'short', tone: 'info', title: 'A partial swing', text: `${how}, so this reads as a chip, pitch or half swing. On those an open face and a path to the left are often deliberate, and smash and launch run low, so these numbers aren't judged as faults. ${fin(p) ? `Path ${r1(Math.abs(shot.path))}° ${p < 0 ? 'out-to-in' : 'in-to-out'}` : ''}${fin(ftp) ? `, face ${r1(Math.abs(ftp))}° ${ftp > 0 ? 'open' : 'closed'} to it` : ''}${fin(shot.attack) ? `, attack ${r1(shot.attack)}°` : ''}.`, size: 'part', by: size.by });
    if (fin(shot.attack) && shot.attack > 0 && (kind === 'wedge' || kind === 'iron')) add({ id: 'aoa_up', fault: has('hanging_back') ? 'hanging_back' : '', title: `Attack ${r1(shot.attack)}°: scooping the chip`, text: 'Even on a chip the club should still be travelling down at impact. Weight on the lead foot, hands slightly ahead of the ball.', check: 'Attack angle below 0° on RangeX for 8 of 10 chips.' });
    return out;
  }

  // Path
  if (fin(p) && p <= -3) {
    if (has('over_the_top')) add({ id: 'path_ott', fault: 'over_the_top', title: 'Out-to-in path, and the video shows why',
      text: `RangeX measured a ${lr(shot.path, flip)} club path, and the down-the-line video shows your hands moving out over the plane from the top. The ball and the body agree: this is the move to fix first.`,
      check: 'Next shots: club path between -2° and +2° on RangeX while the hands drop under the backswing path on video.' });
    else if (has('early_extension')) add({ id: 'path_ee', fault: 'early_extension', title: 'Out-to-in path from standing up',
      text: `Club path ${lr(shot.path, flip)}. Your hands don't come over the top on video, but your hips move toward the ball (early extension): that blocks the turn, the arms get pushed out and the club swings left.`,
      check: 'Keep your backside on the "wall" behind you through impact; the path should move toward 0° within a bucket.' });
    else if (has('reverse_pivot')) add({ id: 'path_rp', fault: 'reverse_pivot', title: 'Out-to-in path from the backswing pivot',
      text: `Club path ${lr(shot.path, flip)}. The face-on video shows your weight moving toward the target in the backswing (reverse pivot), which leaves the upper body to fire out from the top.`,
      check: 'Load into the trail hip at the top; the path should come back toward 0°.' });
    else add({ id: 'path_out', fault: sawDTL ? '' : 'over_the_top', title: 'Out-to-in path',
      text: `RangeX measured a ${lr(shot.path, flip)} path. ${sawDTL ? 'The video doesn\'t show a clear over-the-top move, so check the setup first: ball position too far forward or shoulders aimed left both pull the path left.' : 'Film down the line to see where it comes from; the usual cause is the shoulders starting the downswing.'}`,
      check: 'Lay an alignment stick on your toe line and one on the ball-target line; the path should read within ±2°.' });
  } else if (fin(p) && p >= 4) {
    const why = has('hanging_back') ? 'hanging_back' : has('stuck_inside') ? 'stuck_inside' : has('hip_slide') ? 'hip_slide' : '';
    add({ id: 'path_in', fault: why || 'stuck_inside', title: 'In-to-out path',
      text: `Club path ${lr(shot.path, flip)}. ${why === 'hanging_back' ? 'The face-on video shows your weight staying back at impact, so the club keeps swinging out to the right.' : why === 'hip_slide' ? 'The face-on video shows your hips sliding toward the target instead of turning, which leaves the club behind you and swinging out.' : why === 'stuck_inside' ? 'The video shows the club getting stuck behind you in the downswing.' : 'Watch for the club getting stuck behind you; blocks and hooks come from here.'}`,
      check: 'Feel the chest keep turning through impact; path within +1° to +3° is a good draw path.' });
  } else if (fin(p) && Math.abs(p) < 2.5 && !short) add({ id: 'path_ok', tone: 'good', title: 'Path on line', text: `Club path ${r1(Math.abs(shot.path))}° ${p < 0 ? 'out-to-in' : 'in-to-out'}: neutral. Whatever curve you see is coming from the face, not the path.` });

  // Face to path (the curve)
  if (fin(ftp) && Math.abs(ftp) >= 3) {
    const open = ftp > 0;
    add({ id: 'ftp', fault: open && has('lead_arm_collapse') ? 'lead_arm_collapse' : '', title: `Face ${r1(Math.abs(ftp))}° ${open ? 'open' : 'closed'} to the path`,
      text: `That puts ${open ? 'fade/slice' : 'draw/hook'} spin on the ball${fin(shot.spinAxis) ? ` (spin axis ${r1(Math.abs(shot.spinAxis))}°)` : ''}. ${open ? (fin(p) && p <= -3 ? 'With an out-to-in path this is the classic slice: fix the face first, and the path often follows because you stop swinging left to save it.' : 'Square the face through impact: feel the lead-hand knuckles turn down toward the ground after the ball.') : 'Quiet the hands through impact: feel the chest, not the hands, turn the club over.'}`,
      check: `Split-hand drill, 10 half shots: face to path within ±2° on RangeX.` });
  }

  // Attack angle
  if (fin(shot.attack)) {
    if ((kind === 'iron' || kind === 'wedge') && shot.attack > -1) {
      const why = has('hanging_back') ? 'hanging_back' : has('reverse_tilt_impact') ? 'reverse_tilt_impact' : has('finish_on_back_foot') ? 'finish_on_back_foot' : '';
      add({ id: 'aoa_up', fault: why, title: `Attack ${r1(shot.attack)}°: hitting up on an ${kind}`,
        text: `Irons and wedges want a descending blow (${T.attack ? `${T.attack[1]}° to ${T.attack[0]}°` : 'about -2° to -4°'}). ${why ? 'The video shows why: your weight is back at impact, so the low point is behind the ball.' : 'The low point is behind the ball: thin and fat shots come from here.'}`,
        check: 'Towel drill: a towel 10 cm behind the ball, don\'t touch it; RangeX attack should read -2° or lower.' });
    } else if (kind === 'driver' && shot.attack < -2) add({ id: 'aoa_drv', title: `Driver attack ${r1(shot.attack)}°: hitting down`,
      text: 'With the driver a level-to-upward attack adds carry and cuts spin. Tee it higher, ball off the lead heel, and tilt your spine away from the target at address.',
      check: 'Attack angle 0° to +3° on RangeX with the same club speed.' });
    else if ((kind === 'iron' || kind === 'wedge') && shot.attack <= -1 && shot.attack >= -6 && !short) add({ id: 'aoa_ok', tone: 'good', title: 'Good angle of attack', text: `Attack ${r1(shot.attack)}°: a clean, descending strike.` });
  }

  // Strike (full shots only: short pitches and chips have naturally low smash)
  if (fin(shot.smash) && T.smash && !short && !offShot) {
    const [good, low] = T.smash;
    if (shot.smash < low) add({ id: 'strike', fault: has('early_extension') ? 'early_extension' : has('posture_loss_backswing') ? 'posture_loss_backswing' : '', title: `Smash ${shot.smash}: off-centre strike`,
      text: `${club || shot.club} strikes from the centre usually make ${good}+. ${has('early_extension') ? 'The video shows your hips moving toward the ball, which pushes the hands out and the strike to the heel.' : has('posture_loss_backswing') ? 'The video shows you losing posture in the backswing, which moves the strike around.' : 'Spray foot powder on the face to see where you strike.'}`,
      check: `Smash ${good}+ on 7 of 10 balls.` });
    else if (shot.smash >= good) add({ id: 'strike_ok', tone: 'good', title: 'Centred strike', text: `Smash ${shot.smash}: that's a centred strike for this club.` });
  }

  if (size.by === 'assumed' && (sawDTL || sawFO)) out.push({ id: 'size', tone: 'info', title: 'Judged as a full swing', text: 'The replay in this video doesn\'t show the top of the backswing, so the swing is taken as a full one. Film the whole replay and the video will tell full swings from chips and pitches by itself.' });
  if (!sawDTL && !sawFO) out.push({ id: 'noview', tone: 'info', title: 'No swing measured', text: 'The replay in this video didn\'t show a full swing, so these notes come from the ball numbers alone. Film the whole replay, from address to finish.' });
  return out;
}
