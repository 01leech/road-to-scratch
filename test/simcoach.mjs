// Ball + body insights for simulator swings, and the replay window helpers: node test/simcoach.mjs
import { simInsights } from '../js/simcoach.js';
import { paneCrop, cropFromKeys, PANES } from '../js/screenread.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const ids = a => a.map(x => x.id);
const full7 = { club: '7i', carry: 150, total: 160, ballSpeed: 112, clubSpeed: 84, smash: 1.33, attack: -3, path: -5, face: 1, faceToPath: 6 };

let n = simInsights({ shot: full7, faults: [{ id: 'over_the_top' }], views: ['dtl', 'fo'] });
ok(n[0].id === 'path_ott' && n[0].fault === 'over_the_top' && /agree/.test(n[0].text), 'out-to-in path + over the top on video: confirmed, first');
ok(ids(n).includes('ftp') && /slice/.test(n.find(x => x.id === 'ftp').text), 'open face to path explains the slice');
n = simInsights({ shot: full7, faults: [{ id: 'early_extension' }], views: ['dtl'] });
ok(n[0].id === 'path_ee' && n[0].fault === 'early_extension', 'out-to-in path from early extension');
n = simInsights({ shot: full7, faults: [], views: ['dtl'] });
ok(n[0].id === 'path_out' && /setup/.test(n[0].text), 'no body cause on video: check the setup');
n = simInsights({ shot: { ...full7, path: 6, faceToPath: -1 }, faults: [{ id: 'hanging_back' }], views: ['fo'] });
ok(n[0].id === 'path_in' && n[0].fault === 'hanging_back', 'in-to-out path from hanging back');
n = simInsights({ shot: { ...full7, attack: 1.5, path: 0, faceToPath: 0 }, faults: [{ id: 'reverse_tilt_impact' }], views: ['fo'] });
ok(ids(n).includes('aoa_up') && n.find(x => x.id === 'aoa_up').fault === 'reverse_tilt_impact', 'iron hit on the way up, explained by the video');
n = simInsights({ shot: { ...full7, smash: 1.18, path: 0, faceToPath: 0 }, faults: [{ id: 'early_extension' }], views: ['dtl'] });
ok(n.find(x => x.id === 'strike')?.fault === 'early_extension', 'low smash tied to early extension');
n = simInsights({ shot: { ...full7, path: 0.5, faceToPath: 0.5, smash: 1.36 }, faults: [], views: ['dtl'] });
ok(n.every(x => x.tone !== 'work') && ids(n).includes('path_ok') && ids(n).includes('strike_ok'), 'a good shot gets good notes only');
n = simInsights({ shot: { club: 'Driver', carry: 230, attack: -3.5, path: 0, faceToPath: 0, smash: 1.46 }, views: ['dtl'] });
ok(ids(n).includes('aoa_drv'), 'driver hitting down');
const chip = { club: '56°', carry: 16.5, total: 28.2, smash: 1.01, attack: -4.9, path: -5, face: 1.5, faceToPath: 6.5 };
n = simInsights({ shot: chip, faults: [{ id: 'over_the_top' }], views: ['dtl'], handTop: -0.8 });
ok(n.length === 1 && n[0].id === 'short' && n[0].tone === 'info', 'a chip (short backswing on video) is not diagnosed as a slice');
// the owner's full 56° wedge: 15 m carry, 27 mph, smash 1.01, top of the backswing not on video
const wedge = { club: '56°', carry: 16.5, clubSpeed: 27.2, ballSpeed: 27.5, smash: 1.01, attack: -4.9, path: -5, face: 1.5, faceToPath: 6.5 };
n = simInsights({ shot: wedge, faults: [], views: ['dtl'] });
ok(n[0].id === 'misread' && ids(n).includes('size') && !ids(n).includes('short'), 'short carry alone is not a chip: full swing, numbers flagged');
ok(!ids(n).includes('strike'), 'no smash lecture on a flagged shot');
n = simInsights({ shot: wedge, faults: [], views: ['dtl'], handTop: 0.1 });
ok(n[0].id === 'misread' && !ids(n).includes('size') && /video shows a full swing/.test(n[0].text), 'hands above the shoulders: full swing by video');
n = simInsights({ shot: { ...wedge, clubSpeed: 25 }, views: ['dtl'], usualSpeed: 45 });
ok(n[0].id === 'misread' && /45 mph for you/.test(n[0].text), 'uses the golfer\'s usual speed');
n = simInsights({ shot: { ...full7 }, views: ['dtl'] });
ok(ids(n).includes('size') && !ids(n).includes('misread'), 'normal full shot: assumed full, no flag');
ok(simInsights({ shot: { ...full7, path: 5 }, faults: [], views: [], handed: 'left' })[0].id === 'path_out', 'left-hander mirrored');
ok(simInsights({ shot: null }).length === 0, 'no shot, no notes');

// replay window: follows the screen, keeps its size
const track = [[0, [136, -0.4, 357], [-9, 125, 1210]], [2, [136, -0.4, 367], [-9, 125, 1190]]];
const crop = paneCrop(track, 'back', 1080, 1920);
const a = crop(0), b = crop(2), m = crop(1);
ok(a[2] === b[2] && a[3] === b[3] && a[2] > 250 && a[3] > 350, 'fixed size: ' + a.slice(2));
ok(b[0] - a[0] === 10 && a[1] - b[1] === 20 && m[0] === a[0] + 5, 'moves with the screen, in between interpolated');
ok(PANES.back.view === 'dtl' && PANES.front.view === 'fo', 'back camera is down the line, front is face on');
const again = cropFromKeys(crop.keys);
ok(JSON.stringify(again(1)) === JSON.stringify(m), 'stored window list gives the same window');
console.log(fail ? `${fail} FAIL` : 'all ok');
process.exit(fail ? 1 : 0);
