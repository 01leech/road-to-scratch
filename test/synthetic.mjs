import { analyze } from '../js/analysis.js';
import { makeFrames } from './gen.mjs';
const show = (name, r) => console.log(name, '| view', r.view, '| swings', r.swings.length,
  '| tempo', r.summary.tempo?.mean, '| faults', r.faults.map(f => f.id + ':' + f.severity).join(', '), '| strengths', r.strengths.length);
show('clean  ', analyze(makeFrames(), 60));
show('EE     ', analyze(makeFrames({ ee: 0.15 }), 60));
show('OTT    ', analyze(makeFrames({ ott: 1 }), 60));
show('quick  ', analyze(makeFrames({ backT: 0.6, downT: 0.35 }), 60));
show('30fps  ', analyze(makeFrames({ fps: 30 }), 30));
show('faceon ', analyze(makeFrames({ view: 'fo' }), 60));
const r = analyze(makeFrames(), 60); console.log(r.swings[0].metrics, r.swings.map(s => [s.address, s.top, s.impact, s.finish]));
